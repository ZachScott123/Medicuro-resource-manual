"use client";

import { useCallback, useEffect, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiX } from "react-icons/fi";
import AdminAccessLists from "./access-list-admins";
import UserAccessLists from "./access-list-users";
import StaffManager from "@/app/components/manager/staff-manager/staff-manager";
import PhysicianManager from "@/app/components/manager/physician-manager/physician-manager";
import SpecialistManager from "@/app/components/manager/specialist-manager/specialist-manager";
import ScrollRevealSection from "@/app/components/scroll-reveal-section";

export default function AdminNotes({ isEditor = false }) {
  const [openMenu, setOpenMenu] = useState("");
  const [counts, setCounts] = useState(null);
  const [countsError, setCountsError] = useState("");

  const refreshCounts = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/counts", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Unable to load admin dashboard counts.");
      }

      setCounts(result);
      setCountsError("");
    } catch (error) {
      setCountsError(error.message || "Unable to load admin dashboard counts.");
    }
  }, []);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  useEffect(() => {
    if (!openMenu) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpenMenu("");
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [openMenu]);

  return (
    <>
      <div className="admin-notes">
        <ScrollRevealSection as="article">
          <div className="admin-note-stat">
            <strong className="admin-note-count">{counts?.staff ?? "—"}</strong>
            <button
              className="admin-notes-btn"
              type="button"
              aria-label="Staff members"
              aria-haspopup="dialog"
              aria-expanded={openMenu === "staff"}
              aria-controls="admin-staff-menu"
              onClick={() => setOpenMenu("staff")}>

              <FiArrowRight aria-hidden="true" />
            </button>
          </div>
          <p>Manage Authenticated Staff Members</p>
          <small>Team and staff member accounts.</small>
        </ScrollRevealSection>
        <ScrollRevealSection as="article">
          <div className="admin-note-stat">
            <strong className="admin-note-count">{counts?.partners ?? "—"}</strong>
            <button
              className="admin-notes-btn"
              type="button"
              aria-label="Authenticated partners"
              aria-haspopup="dialog"
              aria-expanded={openMenu === "partners"}
              aria-controls="admin-partners-menu"
              onClick={() => setOpenMenu("partners")}>

              <FiArrowRight aria-hidden="true" />
            </button>
          </div>
          <p>Manage Authenticated Partners</p>
          <small>Physician and specialist partner accounts.</small>
        </ScrollRevealSection>
        <ScrollRevealSection as="article">
          <div className="admin-note-stat">
            <strong className="admin-note-count">{counts?.accounts ?? "—"}</strong>
            <button
              className="admin-notes-btn"
              type="button"
              aria-label="User accounts"
              aria-haspopup="dialog"
              aria-expanded={openMenu === "accounts"}
              aria-controls="admin-accounts-menu"
              onClick={() => setOpenMenu("accounts")}>

              <FiArrowRight aria-hidden="true" />
            </button>
          </div>
          <p>Manage User Accounts</p>
          <small>Accounts with access to internal resources.</small>
        </ScrollRevealSection>
        <ScrollRevealSection as="article">
          <div className="admin-note-stat">
            <strong className="admin-note-count">{counts?.administrators ?? "—"}</strong>
            <button
              className="admin-notes-btn"
              type="button"
              aria-label="Administrative users"
              aria-haspopup="dialog"
              aria-expanded={openMenu === "administrators"}
              aria-controls="admin-administrators-menu"
              onClick={() => setOpenMenu("administrators")}>

              <FiArrowRight aria-hidden="true" />
            </button>
          </div>
          <p>Manage Administrative Users</p>
          <small>Users who maintain workspace content.</small>
        </ScrollRevealSection>
      </div>

      {countsError && (
        <div className="profile-banner profile-banner-error mt-4" role="alert">
          {countsError}
        </div>
      )}

      {openMenu && (
        <div className="admin-menu-layer">
          <button
            className="admin-menu-backdrop"
            type="button"
            aria-label="Close admin menu"
            onClick={() => setOpenMenu("")}/>

          <aside
            className={`admin-${openMenu}-panel`}
            id={`admin-${openMenu}-menu`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`admin-${openMenu}-title`}>
            
            {openMenu === "staff" && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id="admin-staff-title">Staff Members</h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close staff menu"
                    onClick={() => setOpenMenu("")}
                  >
                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <div className="admin-staff-manager">
                  <StaffManager initialStaff={[]} isEditor={isEditor} onRecordsChange={refreshCounts} />
                </div>
              </>
            )}

            {openMenu === "partners" && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id="admin-partners-title">Authenticated Partners</h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close partners menu"
                    onClick={() => setOpenMenu("")}
                  >
                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <nav className="admin-menu-links" aria-label="Partner actions">
                  <button className="admin-menu-link" type="button" onClick={() => setOpenMenu("physicians")}>
                    <span>Manage physician partners</span>
                    <FiArrowRight aria-hidden="true" />
                  </button>
                  <button className="admin-menu-link" type="button" onClick={() => setOpenMenu("specialists")}>
                    <span>Manage specialist partners</span>
                    <FiArrowRight aria-hidden="true" />
                  </button>
                </nav>
              </>
            )}

            {(openMenu === "physicians" || openMenu === "specialists") && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id={`admin-${openMenu}-title`}>
                    {openMenu === "physicians" ? "Physician Partners" : "Specialist Partners"}
                  </h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close partner menu"
                    onClick={() => setOpenMenu("")}
                  >
                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <div className="admin-partner-manager">
                  {openMenu === "physicians"
                    ? <PhysicianManager initialPhysicians={[]} isEditor={isEditor} onRecordsChange={refreshCounts} />
                    : <SpecialistManager initialSpecialists={[]} isEditor={isEditor} onRecordsChange={refreshCounts} />}
                </div>
              </>
            )}

            {openMenu === "accounts" && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id="admin-accounts-title">User Accounts</h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close user accounts menu"
                    onClick={() => setOpenMenu("")}>

                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <nav className="admin-menu-links" aria-label="User account types">
                  <button className="admin-menu-link" type="button" onClick={() => setOpenMenu("account-staff")}>
                    <span>Manage staff accounts</span>
                    <FiArrowRight aria-hidden="true" />
                  </button>
                  <button className="admin-menu-link" type="button" onClick={() => setOpenMenu("account-partners")}>
                    <span>Manage partner accounts</span>
                    <FiArrowRight aria-hidden="true" />
                  </button>
                </nav>
              </>
            )}

            {(openMenu === "account-staff" || openMenu === "account-partners") && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id={`admin-${openMenu}-title`}>
                    {openMenu === "account-staff" ? "Staff Accounts" : "Partner Accounts"}
                  </h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close user accounts menu"
                    onClick={() => setOpenMenu("")}>
                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <button className="admin-account-back" type="button" onClick={() => setOpenMenu("accounts")}>
                  <FiArrowLeft aria-hidden="true" />
                  Back to account types
                </button>
                <UserAccessLists
                  list={openMenu === "account-staff" ? "staff" : "partners"}
                  onListsChange={refreshCounts}
                />
              </>
            )}

            {openMenu === "administrators" && (
              <>
                <div className="admin-menu-heading">
                  <img src="/medicuro-logo-default.png" alt="Medicuro" className="admin-menu-logo"/>
                  <h2 id="admin-administrators-title">Administrative Users</h2>
                  <button
                    className="admin-menu-close"
                    type="button"
                    aria-label="Close administrative users menu"
                    onClick={() => setOpenMenu("")}>
                      
                    <FiX aria-hidden="true" />
                  </button>
                </div>
                <AdminAccessLists onListsChange={refreshCounts} />
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
