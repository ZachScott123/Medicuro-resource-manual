import { getAuthenticatedUser } from "@/app/lib/auth-session";

export async function requireEmailBuilderStaff() {
  const user = await getAuthenticatedUser();

  if (!user) {
    return { response: Response.json({ error: "Authentication required." }, { status: 401 }) };
  }

  if (!user.isAuthorized) {
    return { response: Response.json({ error: "Staff access required." }, { status: 403 }) };
  }

  return { user };
}
