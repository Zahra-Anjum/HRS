import UniversityLogo from "./UniversityLogo.jsx";

// `title` / `titleClassName` are optional: every existing caller keeps the
// short "HRS UOK" wordmark; the public front-page header passes the full name.
function Logo({ withWordmark = true, size = 34, tone = "ink", className = "", title = "HRS UOK", titleClassName = "text-xl" }) {
  const textColor = tone === "paper" ? "text-paper" : "text-ink";
  const subColor = tone === "paper" ? "text-paper/55" : "text-text-soft";

  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <UniversityLogo size={size} tone={tone} />
      {withWordmark && (
        <span className="flex flex-col leading-none">
          <span className={`font-serif ${titleClassName} tracking-tight ${textColor}`}>{title}</span>
          <span className={`text-[11px] uppercase tracking-[0.14em] ${subColor}`}>
            University of Kotli
          </span>
        </span>
      )}
    </div>
  );
}

export default Logo;
