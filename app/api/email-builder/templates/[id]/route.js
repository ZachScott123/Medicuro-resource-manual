import { ObjectId } from "mongodb";
import { connectToDB } from "@/app/api/databases/guides-db";
import { requireEmailBuilderStaff } from "@/app/lib/email-builder-access";

const collectionName = "email-templates";

export async function GET(request, { params }) {
  try {
    const { response } = await requireEmailBuilderStaff();
    if (response) return response;

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Template not found." }, { status: 404 });
    }

    const { db } = await connectToDB();
    const template = await db.collection(collectionName).findOne({ _id: new ObjectId(id) });
    if (!template) return Response.json({ error: "Template not found." }, { status: 404 });

    if (template.fileType === "pdf") {
      if (new URL(request.url).searchParams.get("download") !== "1") {
        return Response.json({ error: "PDF files are reference downloads, not editable email templates." }, { status: 415 });
      }
      return new Response(Buffer.from(template.fileData, "base64"), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(template.fileName || "template.pdf")}`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

    return Response.json({
      id: template._id.toString(),
      title: template.title,
      fileName: template.fileName,
      fileType: template.fileType,
      html: template.html || ""
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Unable to load email template:", error);
    return Response.json({ error: "Unable to load email template." }, { status: 500 });
  }
}

export async function DELETE(_request, { params }) {
  try {
    const { response } = await requireEmailBuilderStaff();
    if (response) return response;

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Template not found." }, { status: 404 });
    }

    const { db } = await connectToDB();
    const result = await db.collection(collectionName).deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0) {
      return Response.json({ error: "Template not found." }, { status: 404 });
    }

    return Response.json({ id });
  } catch (error) {
    console.error("Unable to delete email template:", error);
    return Response.json({ error: "Unable to delete email template." }, { status: 500 });
  }
}
