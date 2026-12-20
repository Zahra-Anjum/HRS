import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import UniversityLogo from "./UniversityLogo.jsx";
import { getCurrentUser, logout } from "../services/authService.js";

const navItems = [
  { key: "dashboard", label: "Dashboard", icon: "grid", to: "/hod" },
  { key: "cases", label: "Department cases", icon: "eye", to: "/hod/cases" },
  { key: "reports", label: "My reports", icon: "file", to: "/reports" },
  { key: "file", label: "File a report", icon: "plus", to: "/file-report" },
  { key: "profile", label: "Profile", icon: "user", to: "/profile" },
  { key: "settings", label: "Settings", icon: "gear", to: "/settings" },
];

function NavIcon({ name, className = "" }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 18,
    height: 18,
    fill: "none",
    "aria-hidden": true,
    className,
  };

  switch (name) {
    case "grid":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common}>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "file":
      return (
        <svg {...common}>
          <path d="M6 3.5h8l4 4V19a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 3.5V8h4" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M8.5 12.5h7M8.5 16h7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "user":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M4.5 19.5c1-4 4-6.3 7.5-6.3s6.5 2.3 7.5 6.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "gear":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4M17.7 17.7l-1.4-1.4M7.7 7.7 6.3 6.3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      );
    default:
      return null;
  }
}

/**
 * Layout for the HOD area. An HOD gets a read-only window onto their own
 * department's cases (dashboard + "Department cases") alongside the same
 * personal-reporter tools every reporter role has (my reports / file a
 * report / profile / settings). There is deliberately no action the HOD
 * can take on a department case here — no status change, no assignment —
 * matching the backend, which only lets Registrar/Committee members write to
 * a complaint.
 */
function HodLayout({ active = "dashboard", title, subtitle, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  // Phone menu: Escape closes it.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);
  const navigate = useNavigate();
  const currentUser = getCurrentUser();
  const resolvedName = currentUser?.name || "Head of Department";
  const resolvedTag = [currentUser?.role, currentUser?.department].filter(Boolean).join(", ");
  const initials = resolvedName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  function handleLogout() {
    logout().finally(() => navigate("/login", { replace: true }));
  }

  return (
    <div className="min-h-screen bg-paper-alt md:flex">
      {/* Phone top bar: stays at the top while scrolling; the menu drops down over the page */}
      <div className="sticky top-0 z-40 md:hidden">
      <div className="flex items-center justify-between border-b border-line bg-paper px-4 py-2.5 shadow-[0_1px_6px_rgba(13,36,56,0.06)]">
        <Link to="/" aria-label="HRS UOK home" className="flex items-center gap-2.5">
          <UniversityLogo size={32} tone="ink" />
          <span className="font-serif text-xl text-ink tracking-tight">HRS UOK</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-controls="hod-mobile-nav"
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          className="flex h-10 w-10 items-center justify-center rounded-sm border border-line text-ink"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
            {mobileOpen ? (
              <path d="M5 5 19 19 M19 5 5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>

      {mobileOpen && (
        <>
        <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setMobileOpen(false)} className="fixed inset-0 -z-10 bg-ink/30" />
        <nav id="hod-mobile-nav" className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-line bg-paper px-3 py-3 shadow-xl">
          {navItems.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left text-sm ${
                active === item.key ? "bg-ink text-paper" : "text-text-soft hover:bg-paper-alt hover:text-ink"
              }`}
            >
              <NavIcon name={item.icon} />
              {item.label}
            </Link>
          ))}
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-line px-3 pt-3">
            <p className="min-w-0 truncate text-xs text-text-soft">
              Signed in as <span className="font-medium text-ink">{getCurrentUser()?.name || "you"}</span>
            </p>
            <button type="button" onClick={handleLogout} className="shrink-0 rounded-sm border border-line px-3 py-1.5 text-xs font-medium text-ink">
              Log out
            </button>
          </div>
        </nav>
        </>
      )}
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-ink text-paper md:flex">
        <Link to="/" aria-label="HRS UOK home" className="flex items-center gap-3 px-6 py-6">
          <UniversityLogo size={42} tone="paper" />
          <span className="flex flex-col leading-none">
            <span className="font-serif text-xl text-paper tracking-tight">HRS UOK</span>
            <span className="text-[11px] uppercase tracking-[0.14em] text-paper/50">HOD view</span>
          </span>
        </Link>

        <nav className="mt-2 flex-1 space-y-1 px-3">
          {navItems.map((item) => {
            const isActive = active === item.key;
            return (
              <Link
                key={item.key}
                to={item.to}
                className={`relative flex w-full items-center gap-3 overflow-hidden rounded-sm border py-2.5 pl-4 pr-3 text-left text-sm transition-colors ${
                  isActive
                    ? "border-sky-400/30 bg-sky-500/15 text-paper"
                    : "border-transparent text-paper/60 hover:bg-paper/5 hover:text-paper"
                }`}
              >
                {isActive && <span className="absolute inset-y-1 left-0 w-[3px] rounded-full bg-sky-400" aria-hidden="true" />}
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isActive ? "bg-sky-400/20 text-sky-300" : "text-paper/50"
                  }`}
                >
                  <NavIcon name={item.icon} />
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-paper/10 px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-paper/10 font-serif text-sm text-gold-light">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-paper">{resolvedName}</p>
              <p className="truncate text-xs text-paper/50">{resolvedTag}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 inline-block text-xs text-paper/60 underline decoration-paper/20 underline-offset-4 hover:text-gold-light"
          >
            Log out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1">
        <header className="relative overflow-hidden border-b border-line bg-gradient-to-r from-ink to-ink-light px-5 py-6 sm:px-8 md:px-10 max-sm:px-4 max-sm:py-4">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-gold-light via-gold to-gold-light opacity-90" aria-hidden="true" />
          <p className="text-xs uppercase tracking-[0.14em] text-gold-light">
            {currentUser?.department ? `${currentUser.department} — HOD view` : "HOD view"}
          </p>
          <h1 className="mt-1.5 font-serif text-2xl text-paper sm:text-3xl max-sm:mt-1 max-sm:text-[1.4rem] max-sm:leading-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-paper/70 max-sm:text-[13px] max-sm:leading-snug">{subtitle}</p>}
        </header>

        <main className="px-5 py-8 sm:px-8 md:px-10 max-sm:px-4 max-sm:pb-24 max-sm:pt-5">{children}</main>
      </div>
    </div>
  );
}

export default HodLayout;
