import { connectToDB } from "@/app/api/databases/guides-db";
import { guideCategorySchema, parseBody } from "@/app/api/validation";
import { getAuthenticatedUser, isAuthorizedEmail } from "@/app/lib/auth-session";

const collectionName = "guide-categories";

function serializeCategory(category) {
  return {
    id: category.id || category._id?.toString(),
    name: category.name || "",
    folders: Array.isArray(category.folders) ? category.folders : []
  };
}

export async function GET() {
  const user = await getAuthenticatedUser();

  if (!user || (!user.isAuthorized && !user.isPhysicianSpecialist)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { db } = await connectToDB();
    const categories = await db.collection(collectionName).find({}).sort({ name: 1 }).toArray();
    return Response.json(categories.map(serializeCategory));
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
