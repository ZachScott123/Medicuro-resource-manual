import { redirect } from "next/navigation";
import EmailBuilder from "@/app/components/email-builder/email-builder";
import { getCurrentUser } from "@/app/lib/current-user";

export default async function EmailBuilderPage() {
  /*const user = await getCurrentUser();

  if (!user.authenticated) {
    redirect("/login");
  }

  if (!user.isAuthorized) {
    redirect("/medicuro-resources");
  }*/

  return <EmailBuilder />;
}
