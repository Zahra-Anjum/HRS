import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar.jsx";
import UniversityLogo from "../components/UniversityLogo.jsx";

const trustPoints = [
  {
    icon: "lock",
    label: "Encrypted evidence vault",
    detail: "Every file you attach is encrypted with AES-256 at rest.",
  },
  {
    icon: "shield",
    label: "HEC policy compliant",
    detail: "Built against the HEC Policy on Protection Against Harassment (Revised 2025).",
  },
  {
    icon: "mask",
    label: "Anonymous option",
    detail: "Report with your identity masked, if that's what you need.",
  },
  {
    icon: "chat",
    label: "English & Urdu chatbot",
    detail: "Ask questions or file a report by conversation, in either language.",
  },
];

const steps = [
  {
    n: "1",
    title: "Report",
    body: "Describe what happened in your own words, choose a category, and attach evidence if you have it. Submitting takes under ten minutes, and you can save a draft and come back to it.",
  },
  {
    n: "2",
    title: "Investigate",
    body: "Your case reaches the inquiry committee within minutes. They have 30 days to investigate, with reminders sent as that deadline approaches so nothing sits untouched.",
  },
  {
    n: "3",
    title: "Resolve",
    body: "You receive a written decision and a resolution letter. If you disagree with the outcome, you have 14 days to bring it to a different, senior reviewer through the appeal portal.",
  },
];

const audiences = [
  {
    icon: "student",
    title: "Students",
    body: "File a complaint about a fellow student, a faculty member, or staff — and follow its progress from your own dashboard. Register with your university registration number.",
  },
  {
    icon: "faculty",
    title: "Faculty & HODs",
    body: "Report an incident, or take part in an inquiry as an assigned committee member. Register with your university-issued email.",
  },
  {
    icon: "anyone",
    title: "Anyone, without an account",
    body: "Read the harassment policy and speak to the chatbot before you decide whether, or how, to report.",
  },
];

function TrustIcon({ name }) {
  const common = { viewBox: "0 0 24 24", width: 20, height: 20, fill: "none", "aria-hidden": true };
  switch (name) {
    case "lock":
      return (
        <svg {...common}>
          <rect x="5" y="10.5" width="14" height="9.5" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="12" cy="15" r="1.6" fill="currentColor" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path
            d="M12 3.5 19 6.3v5.4c0 5-3 8.5-7 9.8-4-1.3-7-4.8-7-9.8V6.3L12 3.5Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="m9 12 2 2 4-4.3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "mask":
      return (
        <svg {...common}>
          <path
            d="M4 9c2.5-1.6 5.3-2 8-2s5.5.4 8 2c0 5.5-2.8 10-8 12-5.2-2-8-6.5-8-12Z"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="9.3" cy="11" r="1.3" fill="currentColor" />
          <circle cx="14.7" cy="11" r="1.3" fill="currentColor" />
        </svg>
      );
    case "chat":
      return (
        <svg {...common}>
          <path
            d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 3.5V16h-1A2.5 2.5 0 0 1 2 13.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M7.5 8.5h9M7.5 11.5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

function AudienceIcon({ name }) {
  const common = { viewBox: "0 0 24 24", width: 22, height: 22, fill: "none", "aria-hidden": true };
  switch (name) {
    case "student":
      return (
        <svg {...common}>
          <path d="M2 8.5 12 4l10 4.5-10 4.5-10-4.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M6.5 10.8v4.4c0 1.6 2.5 3 5.5 3s5.5-1.4 5.5-3v-4.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "faculty":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5 19.5c1-4 4-6.2 7-6.2s6 2.2 7 6.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M9 4.2c.9-.6 1.9-.9 3-.9 2.5 0 4.6 1.6 5.3 3.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M3.5 12h17M12 3.5c2.2 2.3 3.4 5.3 3.4 8.5s-1.2 6.2-3.4 8.5c-2.2-2.3-3.4-5.3-3.4-8.5S9.8 5.8 12 3.5Z" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
  }
}

function Landing() {
  const { hash } = useLocation();

  // Jump to the right section when arriving with a hash — either from a
  // fresh load of e.g. /#confidentiality, or after Navbar routes here from
  // another page with a section hash attached (React Router's client-side
  // navigation doesn't do this automatically the way a full page load does).
  useEffect(() => {
    if (!hash) return;
    const el = document.querySelector(hash);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash]);

  return (
    <div className="min-h-screen bg-paper">
      <Navbar />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0 -z-20"
          style={{
            background:
              "radial-gradient(60% 55% at 82% 18%, rgba(15,143,134,0.10) 0%, rgba(15,143,134,0) 60%), radial-gradient(45% 40% at 8% 92%, rgba(13,36,56,0.06) 0%, rgba(13,36,56,0) 60%)",
          }}
          aria-hidden="true"
        />
        <svg
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full opacity-[0.05]"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern id="hero-circuit" width="120" height="120" patternUnits="userSpaceOnUse">
              <path
                d="M10 0v40M10 40H50M50 40v50M50 90H110M110 0v40M110 40H90M90 40v30M0 70H30M30 70v40"
                fill="none"
                stroke="#0d2438"
                strokeWidth="1.2"
              />
              <circle cx="10" cy="40" r="3" fill="#0f8f86" />
              <circle cx="50" cy="90" r="3" fill="#0d2438" />
              <circle cx="110" cy="40" r="3" fill="#0f8f86" />
              <circle cx="30" cy="110" r="3" fill="#0d2438" />
              <rect x="45" y="35" width="10" height="10" fill="none" stroke="#0d2438" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hero-circuit)" />
        </svg>

        <div className="mx-auto max-w-6xl px-5 pt-14 pb-16 sm:px-6 md:px-10 md:pt-24 md:pb-28">
          <div className="grid items-center gap-12 md:grid-cols-[1.1fr_0.9fr] md:gap-14">
            <div>
              <p className="mb-5 flex items-center gap-2 text-sm tracking-wide text-gold-deep">
                <span className="h-px w-6 bg-gold" aria-hidden="true" />
                University of Kotli, Azad Jammu &amp; Kashmir
              </p>
              <h1 className="max-w-lg font-serif text-[2.3rem] leading-[1.14] text-ink sm:text-5xl md:text-[3.2rem]">
                A confidential way to report harassment on campus
              </h1>
              <p className="mt-6 max-w-md text-base leading-relaxed text-text-soft">
                The Harassment Reporting System lets any student or faculty member at UOK report an
                incident, track it through investigation, and reach a
                resolution — with your identity protected at every step, or
                left out entirely if you choose to report anonymously.
              </p>
              <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link
                  to="/register"
                  className="rounded-sm bg-ink px-6 py-3 text-center text-sm font-medium text-paper transition-colors hover:bg-ink-light"
                >
                  File a report
                </Link>
                <Link
                  to="/login"
                  className="text-center text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
                >
                  Already registered? Log in
                </Link>
                <Link
                  to="/follow-up"
                  className="text-center text-sm text-text-soft underline decoration-line underline-offset-4 hover:text-ink hover:decoration-gold"
                >
                  Filed anonymously? Follow up
                </Link>
              </div>

              <div className="mt-10 flex items-center gap-6 border-t border-line pt-6 sm:gap-10">
                <div>
                  <p className="font-serif text-2xl text-ink">30 days</p>
                  <p className="text-xs text-text-soft">Guaranteed investigation window</p>
                </div>
                <div className="h-8 w-px bg-line" aria-hidden="true" />
                <div>
                  <p className="font-serif text-2xl text-ink">100%</p>
                  <p className="text-xs text-text-soft">Confidential, or fully anonymous</p>
                </div>
              </div>
            </div>

            <div className="flex justify-center md:justify-end">
              <div className="relative flex h-64 w-64 items-center justify-center sm:h-80 sm:w-80">
                {/* Slowly turning gradient ring — the section's one deliberate animated moment */}
                <span
                  className="animate-spin-slow absolute inset-0 rounded-full"
                  style={{
                    background: "conic-gradient(from 200deg, #0d2438, #0f8f86, #7fd9d1, #0d2438)",
                    opacity: 0.22,
                    maskImage: "radial-gradient(circle, transparent 58%, black 60%, black 72%, transparent 74%)",
                    WebkitMaskImage:
                      "radial-gradient(circle, transparent 58%, black 60%, black 72%, transparent 74%)",
                  }}
                  aria-hidden="true"
                />
                <span className="absolute inset-8 rounded-full border border-line" aria-hidden="true" />
                <span className="animate-pulse-soft absolute inset-16 rounded-full bg-gold/10" aria-hidden="true" />

                {/* Doodle accents orbiting the badge */}
                <span
                  className="animate-float-slow absolute left-2 top-6 h-3 w-3 rounded-full bg-gold-light sm:left-3 sm:top-8"
                  aria-hidden="true"
                />
                <span
                  className="animate-float-slower absolute bottom-10 left-0 h-2 w-2 rounded-full bg-gold sm:bottom-14"
                  aria-hidden="true"
                />
                <svg
                  className="animate-float-slower absolute right-4 top-2 h-5 w-5 text-gold-deep/70 sm:right-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <svg
                  className="animate-float-slow absolute bottom-4 right-8 h-4 w-4 text-ink/25"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.6" />
                </svg>

                <div className="relative flex h-32 w-32 items-center justify-center rounded-full bg-paper shadow-[0_12px_36px_rgba(13,36,56,0.16)] sm:h-40 sm:w-40">
                  <UniversityLogo size={112} />
                </div>

                <div className="animate-float-slower absolute -bottom-2 left-1/2 w-52 -translate-x-1/2 rounded-sm border border-line bg-paper px-4 py-3 text-left shadow-[0_8px_20px_rgba(13,36,56,0.1)] sm:left-auto sm:right-[-1rem] sm:translate-x-0">
                  <p className="text-[11px] uppercase tracking-[0.1em] text-gold-deep">Case reference</p>
                  <p className="mt-1 font-serif text-base text-ink">HRS-2026-0128</p>
                  <p className="mt-0.5 text-xs text-text-soft">Under investigation · Committee assigned</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust strip */}
      <section id="confidentiality" className="relative overflow-hidden border-y border-line bg-paper-alt">
        <svg className="pointer-events-none absolute right-6 top-6 h-16 w-16 text-ink/5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.8 2.8M15.2 15.2 18 18M18 6l-2.8 2.8M8.8 15.2 6 18" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        <div className="relative mx-auto grid max-w-6xl gap-8 px-5 py-12 sm:grid-cols-2 sm:px-6 md:grid-cols-4 md:px-10">
          {trustPoints.map((point) => (
            <div key={point.label}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-gold-light">
                <TrustIcon name={point.icon} />
              </span>
              <p className="mt-3.5 font-serif text-lg text-ink">{point.label}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-text-soft">{point.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-5 py-16 sm:px-6 md:px-10 md:py-20">
        <h2 className="font-serif text-2xl text-ink sm:text-3xl">How a report moves forward</h2>
        <p className="mt-3 max-w-xl text-text-soft">
          Every case follows the same three stages, with clear deadlines set
          by university policy.
        </p>

        <div className="relative mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          <div className="absolute left-0 right-0 top-5 hidden h-px bg-line md:block" aria-hidden="true" />
          {steps.map((step) => (
            <div key={step.n} className="relative">
              <span className="relative z-10 flex h-10 w-10 items-center justify-center rounded-full bg-ink font-serif text-base text-gold-light">
                {step.n}
              </span>
              <h3 className="mt-4 font-serif text-xl text-ink">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-text-soft">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Who it's for */}
      <section id="who-can-use-it" className="relative overflow-hidden bg-ink">
        <span className="animate-float-slow absolute -left-6 top-10 h-24 w-24 rounded-full bg-gold/10 blur-2xl" aria-hidden="true" />
        <span className="animate-float-slower absolute -right-10 bottom-0 h-32 w-32 rounded-full bg-gold-light/10 blur-2xl" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-5 py-16 sm:px-6 md:px-10 md:py-20">
          <h2 className="font-serif text-2xl text-paper sm:text-3xl">Who the Harassment Reporting System is for</h2>
          <div className="mt-10 grid gap-10 sm:grid-cols-3 md:mt-12">
            {audiences.map((a) => (
              <div key={a.title}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-paper/10 text-gold-light">
                  <AudienceIcon name={a.icon} />
                </span>
                <h3 className="mt-4 font-serif text-lg text-gold-light">{a.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-paper/75">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Chatbot / support callout */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-6 md:px-10 md:py-20">
        <div className="grid items-center gap-8 rounded-sm border border-line bg-paper-alt p-6 sm:p-8 md:grid-cols-[1fr_auto] md:gap-10 md:p-10">
          <div>
            <h2 className="font-serif text-xl text-ink sm:text-2xl">
              Not sure where to start? Ask the chatbot.
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-text-soft">
              The Harassment Reporting System assistant can explain the harassment policy, walk
              you through filing a complaint step by step, or simply listen
              — in English or Urdu. If you mention that you're in crisis, it
              will immediately share the campus counselling centre's contact
              details. It offers guidance only, not legal advice.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("hrs-open-chat"))}
            className="whitespace-nowrap rounded-sm border border-ink px-6 py-3 text-center text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
          >
            Chat with the assistant
          </button>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-10 text-sm text-text-soft sm:px-6 md:px-10">
          <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
            <p className="max-w-sm leading-relaxed">
              If you are in immediate distress, please contact the UOK
              campus counselling centre or your nearest emergency service —
              this platform supports a reporting process and is not a crisis
              line.
            </p>
            <div className="flex items-center gap-3 sm:flex-row-reverse">
              <UniversityLogo size={40} />
              <div className="sm:text-right">
                <p>Harassment Reporting System</p>
                <p>University of Kotli, Azad Jammu &amp; Kashmir</p>
                <p className="mt-2 text-xs">Final Year Project, 2026</p>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default Landing;
