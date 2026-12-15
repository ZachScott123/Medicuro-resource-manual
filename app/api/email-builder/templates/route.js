import { simpleParser } from "mailparser";
import { connectToDB } from "@/app/api/databases/guides-db";
import { requireEmailBuilderStaff } from "@/app/lib/email-builder-access";

const collectionName = "email-templates";
const textFileLimit = 2 * 1024 * 1024;
const pdfFileLimit = 8 * 1024 * 1024;
const editableExtensions = new Set(["html", "htm", "txt", "eml"]);

function getTemplateSummary(record) {
  return {
    id: record._id.toString(),
    title: record.title,
    fileName: record.fileName,
    fileType: record.fileType,
    createdAt: record.createdAt,
    uploadedBy: record.uploadedBy
  };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function textToHtml(value) {
  return value
    .split(/\r?\n/)
    .map((line) => `<p>${line ? escapeHtml(line) : "<br>"}</p>`)
    .join("");
}

export async function GET() {
  let response;
  try {
    ({ response } = await requireEmailBuilderStaff());
    if (response) return response;

    const { db } = await connectToDB();
    const records = await db.collection(collectionName)
      .find({}, { projection: { title: 1, fileName: 1, fileType: 1, createdAt: 1, uploadedBy: 1 } })
      .sort({ createdAt: -1 })
      .toArray();

    return Response.json(records.map(getTemplateSummary), {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    console.error("Unable to load email templates:", error);
    return Response.json({ error: "Unable to load email templates." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { response, user } = await requireEmailBuilderStaff();
    if (response) return response;

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return Response.json({ error: "The upload request is not valid." }, { status: 400 });
    }

    const file = formData.get("file");
    const submittedTitle = formData.get("title");

    if (!(file instanceof File) || !file.name) {
      return Response.json({ error: "Choose an email template file." }, { status: 400 });
    }

    const extension = file.name.split(".").pop()?.toLowerCase() || "";
    const isPdf = extension === "pdf";
    if (!isPdf && !editableExtensions.has(extension)) {
      return Response.json({ error: "Upload an HTML, HTM, EML, TXT, or PDF file." }, { status: 400 });
    }

    const maximumSize = isPdf ? pdfFileLimit : textFileLimit;
    if (file.size === 0 || file.size > maximumSize) {
      return Response.json({
        error: isPdf
          ? "PDF templates must be smaller than 8 MB."
          : "Editable templates must be smaller than 2 MB."
      }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    let html = "";
    if (isPdf) {
      if (buffer.subarray(0, 5).toString() !== "%PDF-") {
        return Response.json({ error: "The selected file is not a valid PDF." }, { status: 400 });
      }
    } else if (extension === "eml") {
      let parsed;
      try {
        parsed = await simpleParser(buffer);
      } catch {
        return Response.json({ error: "The EML file could not be read." }, { status: 400 });
      }
      html = typeof parsed.html === "string" && parsed.html.trim()
        ? parsed.html
        : textToHtml(parsed.text || "");
      if (!html.trim()) {
        return Response.json({ error: "The EML file does not contain an email body." }, { status: 400 });
      }
    } else {
      let content;
      try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      } catch {
        return Response.json({ error: "The selected file must contain valid UTF-8 text or HTML." }, { status: 400 });
      }
      if (!content.trim() || content.includes("\u0000")) {
        return Response.json({ error: "The selected file does not contain valid text or HTML." }, { status: 400 });
      }
      html = extension === "txt" ? textToHtml(content) : content;
    }

    const title = typeof submittedTitle === "string" && submittedTitle.trim()
      ? submittedTitle.trim().slice(0, 160)
      : file.name.replace(/\.[^.]+$/, "").slice(0, 160);
    const record = {
      title,
      fileName: file.name.slice(0, 255),
      fileType: isPdf ? "pdf" : extension,
      createdAt: new Date().toISOString(),
      uploadedBy: user.email,
      ...(isPdf
        ? { fileData: buffer.toString("base64") }
        : { html })
    };

    const { db } = await connectToDB();
    const result = await db.collection(collectionName).insertOne(record);
    return Response.json(getTemplateSummary({ ...record, _id: result.insertedId }), { status: 201 });
  } catch (error) {
    console.error("Unable to save email template:", error);
    return Response.json({ error: "Unable to save email template." }, { status: 500 });
  }
}
