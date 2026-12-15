import { ObjectId } from "mongodb";
import { connectToDB } from "@/app/api/databases/guides-db";
import { requireEmailBuilderStaff } from "@/app/lib/email-builder-access";

const collectionName = "email-workspaces";
const maxHtmlLength = 2 * 1024 * 1024;

export async function PUT(request, { params }) {
  try {
    const { response, user } = await requireEmailBuilderStaff();
    if (response) return response;

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Draft not found." }, { status: 404 });
    }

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
      body.html.length > maxHtmlLength
    ) {
      return Response.json({ error: "Provide a valid draft title and email HTML." }, { status: 400 });
    }

    const { db } = await connectToDB();
    const drafts = db.collection(collectionName);
    const result = await drafts.updateOne(
      { _id: new ObjectId(id), ownerEmail: user.email },
      { $set: { title: body.title.trim(), html: body.html, updatedAt: new Date().toISOString() } }
    );
    if (result.matchedCount === 0) {
      return Response.json({ error: "Draft not found." }, { status: 404 });
    }

    const draft = await drafts.findOne({ _id: new ObjectId(id), ownerEmail: user.email });
    return Response.json({
      id,
      title: draft.title,
      html: draft.html,
      templateId: draft.templateId || "",
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt
    });
  } catch (error) {
    console.error("Unable to save email workspace draft:", error);
    return Response.json({ error: "Unable to save email workspace draft." }, { status: 500 });
  }
}

export async function DELETE(_request, { params }) {
  try {
    const { response, user } = await requireEmailBuilderStaff();
    if (response) return response;

    const { id } = await params;
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Draft not found." }, { status: 404 });
    }

    const { db } = await connectToDB();
    const result = await db.collection(collectionName).deleteOne({
      _id: new ObjectId(id),
      ownerEmail: user.email
    });
    if (result.deletedCount === 0) {
      return Response.json({ error: "Draft not found." }, { status: 404 });
    }

    return Response.json({ id });
  } catch (error) {
    console.error("Unable to delete email workspace draft:", error);
    return Response.json({ error: "Unable to delete email workspace draft." }, { status: 500 });
  }
}
