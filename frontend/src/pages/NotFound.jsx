import { Link } from "react-router-dom";
import Logo from "../components/Logo.jsx";

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-paper px-5 text-center">
      <Logo />
      <p className="mt-10 font-serif text-6xl text-ink">404</p>
      <h1 className="mt-3 font-serif text-2xl text-ink">This page doesn't exist</h1>
      <p className="mt-2 max-w-sm text-sm text-text-soft">
        The page you're looking for may have moved, or the link may be out of date.
      </p>
      <Link
        to="/"
        className="mt-8 rounded-sm bg-ink px-6 py-3 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
      >
        Back to homepage
      </Link>
    </div>
  );
}

export default NotFound;
