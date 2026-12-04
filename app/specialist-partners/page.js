import { redirect } from "next/navigation";
import SpecialistManager from "@/app/components/manager/specialist-manager/specialist-manager";
import { getCurrentUser } from "@/app/lib/current-user";
import ScrollRevealSection from "@/app/components/scroll-reveal-section";

export default async function SpecialistPartners() {
  const { authenticated } = await getCurrentUser();

  if (!authenticated) {
    redirect("/login");
  }

  return (

        <div className="directory-page mx-auto">
            <section className="directory-hero specialist-hero">
                <div className="directory-hero-copy">
                    <div className="eyebrow">— Medicuro specialists —</div>
                    <h1>Our Specialist Network</h1>
                    <ScrollRevealSection as="p">
                        Dedicated specialists helping deliver timely, connected, patient-centered care across the network.
                    </ScrollRevealSection>
                </div>
            </section>
            <SpecialistManager initialSpecialists={[]} showManagementControls={false} showSearch />
        </div>
    );
}