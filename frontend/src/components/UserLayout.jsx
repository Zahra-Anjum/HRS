import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import UniversityLogo from "./UniversityLogo.jsx";
import { getCurrentUser, logout } from "../services/authService.js";
import UnreadMessagesBadge from "./UnreadMessagesBadge.jsx";

// Student and Faculty each have their own dashboard landing page; Staff
// (which has no dedicated dashboard yet) falls back to "My reports" as
// before, so no extra nav item is added for that role.
const DASHBOARD_BY_ROLE = { Student: "/student", Faculty: "/faculty" };

function baseNavItems(role) {
  const items = [];
  if (DASHBOARD_BY_ROLE[role]) {
    items.push({ key: "dashboard", label: "Dashboard", icon: "grid", to: DASHBOARD_BY_ROLE[role] });
  }
  items.push(
    { key: "reports", label: "My reports", icon: "file", to: "/reports" },
    { key: "messages", label: "Messages", icon: "mail", to: "/messages" },
    { key: "file", label: "File a report", icon: "plus", to: "/file-report" },
    { key: "profile", label: "Profile", icon: "user", to: "/profile" },
    { key: "settings", label: "Settings", icon: "gear", to: "/settings" }
  );
  return items;
}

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
    case "grid":
      return (
        <svg {...common}>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="m4 7 8 6 8-6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    default:
      return null;
  }
}

function UserLayout({ active = "profile", title, subtitle, userName, userTag, children }) {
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
  const navItems = baseNavItems(currentUser?.role);
  const resolvedName = userName || currentUser?.name || "Your account";
  const resolvedTag = userTag || [currentUser?.role, currentUser?.department].filter(Boolean).join(", ") || "";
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
          aria-controls="user-mobile-nav"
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
        <nav id="user-mobile-nav" className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-line bg-paper px-3 py-3 shadow-xl">
          {navItems.map((item) => (
            <Link
              key={item.key}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left text-sm ${
                active === item.key
                  ? "bg-ink text-paper"
                  : "text-text-soft hover:bg-paper-alt hover:text-ink"
              }`}
            >
              <NavIcon name={item.icon} />
              {item.label}
              {item.key === "messages" && <UnreadMessagesBadge />}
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
            <span className="text-[11px] uppercase tracking-[0.14em] text-paper/50">
              My account
            </span>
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
                {isActive && (
                  <span className="absolute inset-y-1 left-0 w-[3px] rounded-full bg-sky-400" aria-hidden="true" />
                )}
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isActive ? "bg-sky-400/20 text-sky-300" : "text-paper/50"
                  }`}
                >
                  <NavIcon name={item.icon} />
                </span>
                {item.label}
                {item.key === "messages" && <UnreadMessagesBadge />}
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
        <header className="relative overflow-hidden border-b border-line bg-gradient-to-r from-ink to-ink-light px-5 py-6 sm:px-8 md:px-10 max-sm:px-4 max-sm:py-4"><span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-gold-light via-gold to-gold-light opacity-90" aria-hidden="true" />
          <span className="pointer-events-none absolute -right-12 -top-20 hidden h-52 w-52 rounded-full bg-gradient-to-br from-gold/30 via-gold-light/20 to-transparent blur-2xl sm:block" aria-hidden="true" />
          <span className="animate-float-slow pointer-events-none absolute right-20 top-7 hidden h-3 w-3 rounded-full bg-gold-light/70 sm:block" aria-hidden="true" />
          <span className="animate-float-slower pointer-events-none absolute right-36 top-16 hidden h-2 w-2 rounded-full bg-gold/60 md:block" aria-hidden="true" />
          <svg className="animate-float-slower pointer-events-none absolute right-10 top-16 hidden h-4 w-4 text-gold-light/60 md:block" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <p className="text-xs uppercase tracking-[0.14em] text-gold-light">My account</p>
          <h1 className="mt-1.5 font-serif text-2xl text-paper sm:text-3xl max-sm:mt-1 max-sm:text-[1.4rem] max-sm:leading-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-paper/70 max-sm:text-[13px] max-sm:leading-snug">{subtitle}</p>}
        </header>

        <main className="px-5 py-8 sm:px-8 md:px-10 max-sm:px-4 max-sm:pb-24 max-sm:pt-5">{children}</main>
      </div>
    </div>
  );
}

export default UserLayout;
