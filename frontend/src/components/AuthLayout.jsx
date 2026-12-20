import { Link } from "react-router-dom";
import Logo from "./Logo.jsx";

/**
 * Simplified auth shell: a centered card on a plain background, nothing
 * else. `eyebrow`/`quote`/`attribution` are accepted for backward
 * compatibility with Login/Register but are no longer rendered.
 */
function AuthLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-5 py-12">
      <Link to="/" aria-label="HRS UOK home" className="mb-8 flex items-center gap-3">
        <Logo size={44} />
      </Link>
      <div className="w-full max-w-lg rounded-md border border-line bg-white p-8 shadow-[0_1px_2px_rgba(13,36,56,0.04),0_12px_32px_-8px_rgba(13,36,56,0.12)] sm:p-10">
        {children}
      </div>
    </div>
  );
}

export default AuthLayout;
