import { useEffect, useState } from "react";
import { api } from "../api";
import {
  IconActivity,
  IconFileCheck,
  IconHistory,
  IconLogOut,
  IconPlusCircle,
  IconShield,
  IconUsers,
} from "./Icons";

const DOCTOR_NAV = [
  { id: "patients", label: "Patients", Icon: IconUsers },
  { id: "new-case", label: "New case", Icon: IconPlusCircle },
  { id: "result", label: "Result", Icon: IconFileCheck },
  { id: "history", label: "History", Icon: IconHistory },
];

const ADMIN_NAV = [{ id: "users", label: "Users", Icon: IconUsers }];

export function NoticeBanner() {
  return (
    <div className="notice-banner" role="note">
      <IconShield size={16} />
      <span>
        <strong>Decision support only.</strong> Verify with clinical judgement.
      </span>
    </div>
  );
}

export function Layout({ session, activePage, onNavigate, onSignOut, children }) {
  const [health, setHealth] = useState(null);
  const navItems = session.role === "doctor" ? DOCTOR_NAV : ADMIN_NAV;

  useEffect(() => {
    let active = true;
    api
      .health()
      .then((data) => {
        if (active) setHealth({ ok: true, ...data });
      })
      .catch(() => {
        if (active) setHealth({ ok: false });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <IconActivity size={20} />
          </div>
          <div>
            <div className="brand-title">Clinical Evidence</div>
            <div className="brand-sub">Assistant</div>
          </div>
        </div>

        <div className="user-card">
          <div className="user-avatar">
            {session.username.slice(0, 1).toUpperCase()}
          </div>
          <div className="user-meta">
            <div className="user-name">{session.username}</div>
            <span className={`role-badge role-${session.role}`}>
              {session.role}
            </span>
          </div>
        </div>

        <nav className="nav-menu" aria-label="Primary navigation">
          <div className="nav-label">Workspace</div>
          {navItems.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${activePage === id ? "active" : ""}`}
              onClick={() => onNavigate(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          {health && (
            <div className={`health-pill ${health.ok ? "online" : "offline"}`}>
              <span className="health-dot" />
              {health.ok ? (
                <div className="health-info">
                  <span>API connected</span>
                  <span className="health-meta">
                    {health.reference_cases} refs · {health.embedder} · {health.llm}
                  </span>
                </div>
              ) : (
                <span>API unreachable</span>
              )}
            </div>
          )}

          <button type="button" className="btn-signout" onClick={onSignOut}>
            <IconLogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <NoticeBanner />
        <div className="page-container">{children}</div>
      </main>
    </div>
  );
}
