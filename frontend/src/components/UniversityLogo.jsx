import { useState } from "react";

/**
 * Renders the university's real logo file from /university-logo.png.
 * Until that file is added to the project's `public/` folder, or if it
 * fails to load, this falls back to a drawn placeholder mark so the
 * layout never breaks.
 *
 * The source file has a small amount of white margin baked into its
 * square canvas (common for seal/crest exports), so the image is scaled
 * slightly past its circular frame and cropped with object-cover —
 * object-contain would otherwise leave thin white crescents inside the
 * circle.
 *
 * To use your real crest: drop the official PNG/SVG at
 * `public/university-logo.png` — no code changes needed.
 */
function UniversityLogo({ size = 32, tone = "ink", className = "", alt = "University of Kotli seal" }) {
  const [failed, setFailed] = useState(false);
  const ring = tone === "paper" ? "#f5f8fa" : "#0d2438";
  const fill = tone === "paper" ? "#0d2438" : "#f5f8fa";

  if (failed) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${className}`}
      >
        <circle cx="24" cy="24" r="22.5" fill={ring} stroke="#0f8f86" strokeWidth="1.2" />
        <circle cx="24" cy="19" r="6" fill={fill} />
        <path
          d="M24 27c-6 0-11 3-11 6.7v1.6c3.1 2.2 6.9 3.5 11 3.5s7.9-1.3 11-3.5v-1.6c0-3.7-5-6.7-11-6.7Z"
          fill={fill}
        />
        <circle cx="24" cy="19" r="6" fill="none" stroke="#0f8f86" strokeWidth="1.1" />
      </svg>
    );
  }

  return (
    <span
      className={`relative inline-flex shrink-0 overflow-hidden rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        boxShadow: tone === "paper" ? "0 0 0 2px rgba(245, 248, 250, 0.25)" : "0 0 0 1px rgba(13, 36, 56, 0.08)",
      }}
    >
      <img
        src="/university-logo.png"
        alt={alt}
        className="absolute left-1/2 top-1/2 h-[118%] w-[118%] -translate-x-1/2 -translate-y-1/2 object-cover"
        onError={() => setFailed(true)}
      />
    </span>
  );
}

export default UniversityLogo;
