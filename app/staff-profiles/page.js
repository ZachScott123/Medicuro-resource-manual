import { redirect } from "next/navigation";
import StaffManager from "@/app/components/manager/staff-manager/staff-manager";
import { getCurrentUser } from "@/app/lib/current-user";
import ScrollRevealSection from "@/app/components/scroll-reveal-section";

export default async function StaffProfiles() {
  const { authenticated, isEditor } = await getCurrentUser();

  if (!authenticated) {
    redirect("/login");
  }

  return (
    <div className="directory-page mx-auto">
      <section className="directory-hero staff-hero">
        <div className="directory-hero-copy">
          <div className="eyebrow">— Medicuro team —</div>
          <h1>Meet the People Behind the Care</h1>
          <ScrollRevealSection as="p">
            Meet the team behind accessible, patient-centered virtual healthcare for the communities we serve.
          </ScrollRevealSection>
        </div>
      </section>
      <StaffManager initialStaff={[]} isEditor={isEditor} showManagementControls={false} showSearch />
    </div>
    
    );
}