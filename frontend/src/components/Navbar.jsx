import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Logo from "./Logo.jsx";

const links = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#confidentiality", label: "Confidentiality" },
  { href: "#who-can-use-it", label: "Who it's for" },
];

/**
 * Shared top navigation. Renders on the landing page and — via `variant="minimal"` —
 * on Login/Register too, where the section links (which only exist on "/") are hidden
 * but the logo and active Log in/Register state stay identical.
 */
function Navbar({ variant = "full" }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const onHome = location.pathname === "/";
  const isLogin = location.pathname === "/login";
  const isRegister = location.pathname === "/register";
  const showSections = variant === "full";

  return (
    <header className="sticky top-0 z-30 bg-gradient-to-r from-ink to-ink-light shadow-[0_2px_16px_rgba(13,36,56,0.18)]">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-6 md:px-10 md:py-6">
        <Link
          to="/"
          aria-label="Harassment Reporting System home"
          className="flex min-w-0 items-center gap-3"
          onClick={() => setOpen(false)}
        >
          <Logo
            size={54}
            tone="paper"
            title="Harassment Reporting System"
            titleClassName="text-[15px] leading-tight sm:text-xl"
          />
        </Link>

        {showSections && (
          <nav className="hidden items-center gap-9 text-[15px] text-paper/70 md:flex">
            {links.map((link) =>
              onHome ? (
                <a key={link.href} href={link.href} className="transition-colors hover:text-paper">
                  {link.label}
                </a>
              ) : (
                <Link key={link.href} to={`/${link.href}`} className="transition-colors hover:text-paper">
                  {link.label}
                </Link>
              )
            )}
          </nav>
        )}

        <div className="hidden items-center gap-4 md:flex">
          <Link
            to="/login"
            aria-current={isLogin ? "page" : undefined}
            className={`text-[15px] font-medium transition-colors hover:text-gold-light ${
              isLogin ? "text-gold-light" : "text-paper/85"
            }`}
          >
            Log in
          </Link>
          <Link
            to="/register"
            aria-current={isRegister ? "page" : undefined}
            className={`rounded-sm px-5 py-2.5 text-[15px] font-medium transition-colors ${
              isRegister ? "bg-paper text-ink" : "bg-gold-light text-ink hover:bg-paper"
            }`}
          >
            File a report
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          className="flex h-11 w-11 items-center justify-center rounded-sm border border-paper/25 text-paper md:hidden"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
            {open ? (
              <path d="M5 5 19 19 M19 5 5 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>

      <div
        id="mobile-nav"
        className={`overflow-hidden border-t border-paper/10 bg-ink transition-[max-height] duration-300 ease-out md:hidden ${
          open ? "max-h-96" : "max-h-0 border-t-0"
        }`}
      >
        <nav className="flex flex-col gap-1 px-5 py-4 text-sm">
          {showSections &&
            links.map((link) =>
              onHome ? (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="rounded-sm px-2 py-2.5 text-paper/70 hover:bg-paper/5 hover:text-paper"
                >
                  {link.label}
                </a>
              ) : (
                <Link
                  key={link.href}
                  to={`/${link.href}`}
                  onClick={() => setOpen(false)}
                  className="rounded-sm px-2 py-2.5 text-paper/70 hover:bg-paper/5 hover:text-paper"
                >
                  {link.label}
                </Link>
              )
            )}
          <div className={`flex flex-col gap-2 ${showSections ? "mt-2 border-t border-paper/10 pt-4" : ""}`}>
            <Link
              to="/login"
              onClick={() => setOpen(false)}
              aria-current={isLogin ? "page" : undefined}
              className={`rounded-sm border px-4 py-2.5 text-center font-medium ${
                isLogin ? "border-gold-light text-gold-light" : "border-paper/25 text-paper"
              }`}
            >
              Log in
            </Link>
            <Link
              to="/register"
              onClick={() => setOpen(false)}
              aria-current={isRegister ? "page" : undefined}
              className={`rounded-sm px-4 py-2.5 text-center font-medium ${
                isRegister ? "bg-paper text-ink" : "bg-gold-light text-ink"
              }`}
            >
              File a report
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}

export default Navbar;
