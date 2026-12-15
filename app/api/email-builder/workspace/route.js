import { ObjectId } from "mongodb";
import { connectToDB } from "@/app/api/databases/guides-db";
import { requireEmailBuilderStaff } from "@/app/lib/email-builder-access";

const collectionName = "email-workspaces";
const maxHtmlLength = 2 * 1024 * 1024;

function serializeDraft(record) {
  return {
    id: record._id.toString(),
    title: record.title,
    html: record.html,
    templateId: record.templateId || "",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export async function GET() {
  try {
    const { response, user } = await requireEmailBuilderStaff();
    if (response) return response;

    const { db } = await connectToDB();
    const records = await db.collection(collectionName)
      .find({ ownerEmail: user.email })
      .sort({ updatedAt: -1 })
      .toArray();

    return Response.json(records.map(serializeDraft), {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch (error) {
    console.error("Unable to load email workspace:", error);
    return Response.json({ error: "Unable to load email workspace." }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { response, user } = await requireEmailBuilderStaff();
    if (response) return response;

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "The request body must be valid JSON." }, { status: 400 });
    }

    if (
      typeof body?.title !== "string" ||
      !body.title.trim() ||
      body.title.trim().length > 160 ||
      typeof body?.html !== "string" ||
      !body.html.trim() ||
      body.html.length > maxHtmlLength ||
      (body.templateId && !ObjectId.isValid(body.templateId))
    ) {
      return Response.json({ error: "Provide a valid draft title and email HTML." }, { status: 400 });
    }

    const now = new Date().toISOString();
    const record = {
      title: body.title.trim(),
      html: body.html,
      templateId: body.templateId || "",
      ownerEmail: user.email,
      createdAt: now,
      updatedAt: now
    };

    const { db } = await connectToDB();
    const result = await db.collection(collectionName).insertOne(record);
    return Response.json(serializeDraft({ ...record, _id: result.insertedId }), { status: 201 });
  } catch (error) {
    console.error("Unable to create email workspace draft:", error);
    return Response.json({ error: "Unable to create email workspace draft." }, { status: 500 });
  }
}
