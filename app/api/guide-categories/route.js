import { connectToDB } from "@/app/api/databases/guides-db";
import { guideCategorySchema, parseBody } from "@/app/api/validation";
import { getAuthenticatedUser, isAuthorizedEmail } from "@/app/lib/auth-session";
import { ObjectId } from "mongodb";

const collectionName = "guide-categories";

function serializeCategory(category) {
  return {
    id: category.id || category._id?.toString(),
    name: category.name || "",
    folders: Array.isArray(category.folders) ? category.folders : []
  };
}

function categoryQuery(id) {
  return ObjectId.isValid(id)
    ? { $or: [{ id }, { _id: new ObjectId(id) }] }
    : { id };
}

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user || (!user.isAuthorized && !user.isPhysicianSpecialist)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { db } = await connectToDB();
    const categories = await db.collection(collectionName).find({}).sort({ name: 1 }).toArray();
    const isPartnerOnly = user.isPhysicianSpecialist && !user.isAuthorized && !user.isEditor;
    let availableCategories = categories;
    if (isPartnerOnly) {
      const visibleGuides = await db.collection("guides")
        .find({ partnerViewable: true, type: { $ne: "link" } }, { projection: { folder: 1 } })
        .toArray();
      const visibleFolders = new Set(visibleGuides.map((guide) => guide.folder || "Uncategorized"));
      availableCategories = categories.filter((category) =>
        Array.isArray(category.folders) && category.folders.some((folder) => visibleFolders.has(folder))
      );
    }
    return Response.json(availableCategories.map(serializeCategory));
  } catch (error) {
    console.error("Unable to load guide categories:", error);
    return Response.json({ error: "Unable to load guide categories." }, { status: 500 });
  }
}

export async function POST(request) {
  const user = await getAuthenticatedUser({ requireEditor: true });

  if (!user || !(await isAuthorizedEmail(user.email))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const parsed = parseBody(guideCategorySchema, await request.json());
    if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });

    const { name, folders } = parsed.data;
    const uniqueFolders = [...new Set(folders)];
    const { db } = await connectToDB();
    const categories = db.collection(collectionName);
    const existingCategory = await categories.findOne(
      { name },
      { collation: { locale: "en", strength: 2 } }
    );

    if (existingCategory) {
      return Response.json({ error: "A category with this name already exists." }, { status: 409 });
    }

    const availableFolders = new Set(
      (await db.collection("guides").find({ type: { $ne: "link" } }, { projection: { folder: 1 } }).toArray())
        .map((guide) => guide.folder || "Uncategorized")
    );
    if (uniqueFolders.some((folder) => !availableFolders.has(folder))) {
      return Response.json({ error: "One or more selected folders are no longer available." }, { status: 400 });
    }

    const id = `${name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-") || "category"}-${Date.now()}`;
    const category = { id, name, folders: uniqueFolders };
    await categories.insertOne(category);
    return Response.json(serializeCategory(category), { status: 201 });
  } catch (error) {
    console.error("Unable to save guide category:", error);
    return Response.json({ error: "Unable to save guide category." }, { status: 500 });
  }
}

export async function PUT(request) {
  const user = await getAuthenticatedUser({ requireEditor: true });

  if (!user || !(await isAuthorizedEmail(user.email))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    if (typeof body?.id !== "string" || !body.id.trim()) {
      return Response.json({ error: "A category ID is required." }, { status: 400 });
    }

    const parsed = parseBody(guideCategorySchema, { name: body.name, folders: body.folders });
    if (parsed.error) return Response.json({ error: parsed.error }, { status: 400 });

    const { name, folders } = parsed.data;
    const uniqueFolders = [...new Set(folders)];
    const { db } = await connectToDB();
    const categories = db.collection(collectionName);
    const existingCategory = await categories.findOne(categoryQuery(body.id));
    if (!existingCategory) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }

    const duplicateCategory = await categories.findOne(
      { name, _id: { $ne: existingCategory._id } },
      { collation: { locale: "en", strength: 2 } }
    );
    if (duplicateCategory) {
      return Response.json({ error: "A category with this name already exists." }, { status: 409 });
    }

    const availableFolders = new Set(
      (await db.collection("guides").find({ type: { $ne: "link" } }, { projection: { folder: 1 } }).toArray())
        .map((guide) => guide.folder || "Uncategorized")
    );
    if (uniqueFolders.some((folder) => !availableFolders.has(folder))) {
      return Response.json({ error: "One or more selected folders are no longer available." }, { status: 400 });
    }

    await categories.updateOne(
      { _id: existingCategory._id },
      { $set: { name, folders: uniqueFolders } }
    );
    return Response.json(serializeCategory({ ...existingCategory, name, folders: uniqueFolders }));
  } catch (error) {
    console.error("Unable to update guide category:", error);
    return Response.json({ error: "Unable to update guide category." }, { status: 500 });
  }
}

export async function DELETE(request) {
  const user = await getAuthenticatedUser({ requireEditor: true });

  if (!user || !(await isAuthorizedEmail(user.email))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await request.json();
    if (typeof id !== "string" || !id.trim()) {
      return Response.json({ error: "A category ID is required." }, { status: 400 });
    }

    const { db } = await connectToDB();
    const result = await db.collection(collectionName).deleteOne(categoryQuery(id));
    if (result.deletedCount === 0) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }
    return Response.json({ id });
  } catch (error) {
    console.error("Unable to delete guide category:", error);
    return Response.json({ error: "Unable to delete guide category." }, { status: 500 });
  }
}
