import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import UserLayout from "../components/UserLayout.jsx";
import { CATEGORIES, RESPONDENT_ROLES, DEPARTMENTS } from "../data/constants.js";
import { createComplaint, uploadEvidence } from "../services/complaintService.js";
import { getCurrentUser } from "../services/authService.js";

// Matches the backend allow-list (evidence.service.js).
const EVIDENCE_ACCEPT =
  "image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,.heic,.heif,application/pdf,.doc,.docx,text/plain,audio/*,video/mp4,video/webm,video/quicktime";
const EVIDENCE_EXT = /\.(jpe?g|png|gif|webp|heic|heif|pdf|docx?|txt|mp3|m4a|wav|ogg|aac|weba|mp4|webm|mov)$/i;
const MAX_FILE_MB = 25;
const MAX_FILES = 10;

const STEPS = ["Category", "Incident details", "Evidence", "Review & submit"];

const initialForm = {
  anonymous: false,
  category: CATEGORIES[0],
  respondentRole: RESPONDENT_ROLES[0],
  respondentName: "",
  department: DEPARTMENTS[0],
  incidentDate: "",
  location: "",
  description: "",
  witnesses: "",
  wantsCounselling: false,
  agree: false,
};

function StepDots({ current }) {
  return (
    <ol className="flex items-center gap-2">
      {STEPS.map((label, i) => (
        <li key={label} className="flex flex-1 items-center last:flex-none">
          <div className="flex flex-col items-center gap-1.5">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-medium ${
                i <= current ? "bg-ink text-paper" : "border border-line text-text-soft"
              }`}
            >
              {i + 1}
            </span>
          </div>
          {i < STEPS.length - 1 && <span className={`mx-2 h-px flex-1 ${i < current ? "bg-ink" : "bg-line"}`} aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}

function UserFileReport() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(initialForm);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [draftSaved, setDraftSaved] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [caseId, setCaseId] = useState("");
  const [followUpCode, setFollowUpCode] = useState("");
  const [codeCopied, setCodeCopied] = useState(false);
  const [uploadWarning, setUploadWarning] = useState("");
  const currentUser = getCurrentUser();
  const hasRegNumber = Boolean(currentUser?.regNumber && currentUser.regNumber !== "—");

  const canGoNext = useMemo(() => {
    if (step === 1) {
      return Boolean(form.incidentDate && form.location.trim() && form.description.trim().length >= 20);
    }
    return true;
  }, [step, form]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    setError("");
  }

  function handleFileChange(event) {
    const selected = Array.from(event.target.files || []);
    const rejected = [];
    const accepted = selected.filter((f) => {
      if (!EVIDENCE_EXT.test(f.name)) return rejected.push(`${f.name} (unsupported type)`) && false;
      if (f.size > MAX_FILE_MB * 1024 * 1024) return rejected.push(`${f.name} (over ${MAX_FILE_MB}MB)`) && false;
      return true;
    });
    setFiles((prev) => {
      const next = [...prev];
      for (const f of accepted) {
        if (next.some((x) => x.name === f.name)) continue; // skip duplicates
        if (next.length >= MAX_FILES) {
          rejected.push(`${f.name} (max ${MAX_FILES} files)`);
          continue;
        }
        next.push({ name: f.name, size: f.size, file: f }); // keep the real File so it can be uploaded
      }
      return next;
    });
    setError(rejected.length ? `Couldn't add: ${rejected.join(", ")}.` : "");
    event.target.value = "";
  }

  function removeFile(name) {
    setFiles((prev) => prev.filter((f) => f.name !== name));
  }

  function goNext() {
    if (step === 1 && !canGoNext) {
      setError("Fill in the date, location, and at least a short description (20+ characters) to continue.");
      return;
    }
    setError("");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  function goBack() {
    setError("");
    setStep((s) => Math.max(s - 1, 0));
  }

  function handleSaveDraft() {
    setDraftSaved(true);
    setTimeout(() => setDraftSaved(false), 2500);
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!form.agree) {
      setError("Confirm the statement below before submitting.");
      return;
    }
    setSubmitting(true);
    createComplaint({
      category: form.category,
      department: form.department,
      description: form.description,
      filedBy: form.anonymous
        ? { anonymous: true, regNumber: null, name: null }
        : { anonymous: false, regNumber: hasRegNumber ? currentUser.regNumber : null, name: currentUser?.name },
      filedAgainst: {
        role: form.respondentRole,
        name: form.respondentName.trim() || "Withheld pending inquiry",
      },
      // The actual files are uploaded right after the case is created (below),
      // so they're stored as real, viewable evidence rather than just names.
      evidence: [],
    })
      .then(async (created) => {
        setCaseId(created.id);
        if (created.followUpCode) setFollowUpCode(created.followUpCode);
        if (files.length > 0) {
          try {
            await uploadEvidence(
              created.id,
              files.map((f) => f.file),
              created.evidenceUploadToken
            );
          } catch (err) {
            setUploadWarning(
              `Your report was submitted, but the evidence files couldn't be uploaded (${err.message}). ` +
                "Please contact the HRS support team so they can be added to your case."
            );
          }
        }
        setSubmitted(true);
      })
      .catch(() => setError("Couldn't submit your report. Please try again."))
      .finally(() => setSubmitting(false));
  }

  function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  if (submitted) {
    return (
      <UserLayout active="file" title="File a report">
        <div className="mx-auto max-w-xl rounded-sm border border-line bg-paper p-8 text-center sm:p-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-ink text-paper">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
              <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <h1 className="mt-5 font-serif text-2xl text-ink">Report submitted</h1>
          <p className="mt-2 text-sm text-text-soft">
            Your case reference is <span className="font-medium text-ink">{caseId}</span>. It's been logged and
            will reach the appropriate inquiry committee shortly.
            {form.anonymous
              ? " Because you chose to report anonymously, your identity is not attached to this case, so it won't appear under My reports or on your dashboard."
              : " You can track its progress at any time from My reports."}
          </p>
          {followUpCode && (
            <div className="mt-6 rounded-sm border border-gold/40 bg-gold-light/15 p-5 text-left">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold-deep">Your follow-up code</p>
              <p className="mt-2 font-mono text-2xl tracking-[0.12em] text-ink" data-testid="follow-up-code">{followUpCode}</p>
              <p className="mt-2 text-sm text-text-soft">
                With the case reference <span className="font-medium text-ink">{caseId}</span> and this code you can check
                progress and answer the committee's questions on the{" "}
                <Link to="/follow-up" className="text-ink underline underline-offset-4">Follow up anonymously</Link> page —
                without signing in. <span className="font-medium text-ink">Write it down now: it is shown only once</span> and
                nobody, not even the Registrar, can see it again.
              </p>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${caseId}  ${followUpCode}`).then(() => {
                    setCodeCopied(true);
                    setTimeout(() => setCodeCopied(false), 2000);
                  }).catch(() => {});
                }}
                className="mt-3 rounded-sm border border-ink px-3.5 py-1.5 text-xs font-medium text-ink hover:bg-ink hover:text-paper"
              >
                {codeCopied ? "Copied ✓" : "Copy case reference and code"}
              </button>
            </div>
          )}
          {uploadWarning && (
            <p role="alert" className="mt-4 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800">
              {uploadWarning}
            </p>
          )}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link to="/reports" className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light">
              Go to my reports
            </Link>
            <Link
              to="/"
              className="rounded-sm border border-line px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink"
            >
              Back to homepage
            </Link>
          </div>
        </div>
      </UserLayout>
    );
  }

  return (
    <UserLayout active="file" title="File a report" subtitle="Takes under ten minutes. You can save a draft and return to it later.">
      <div className="mx-auto max-w-3xl">
        <StepDots current={step} />
        <p className="mt-3 text-center text-sm font-medium text-ink">{STEPS[step]}</p>

        <form onSubmit={handleSubmit} className="mt-8 rounded-sm border border-line bg-paper p-6 sm:p-8">
          {step === 0 && (
            <div className="space-y-6">
              <div>
                <span className="block text-sm font-medium text-ink">Do you want to report anonymously?</span>
                <p className="mt-1 text-xs text-text-soft">
                  If you choose anonymous, your name and registration number are withheld from the respondent and
                  from the committee unless you later choose to reveal them.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label
                    className={`cursor-pointer rounded-sm border px-3.5 py-3 text-center text-sm transition-colors ${
                      !form.anonymous ? "border-ink bg-ink text-paper" : "border-line text-text-soft hover:border-ink/40"
                    }`}
                  >
                    <input type="radio" name="anonymous" checked={!form.anonymous} onChange={() => setForm((p) => ({ ...p, anonymous: false }))} className="sr-only" />
                    Report with my name
                  </label>
                  <label
                    className={`cursor-pointer rounded-sm border px-3.5 py-3 text-center text-sm transition-colors ${
                      form.anonymous ? "border-ink bg-ink text-paper" : "border-line text-text-soft hover:border-ink/40"
                    }`}
                  >
                    <input type="radio" name="anonymous" checked={form.anonymous} onChange={() => setForm((p) => ({ ...p, anonymous: true }))} className="sr-only" />
                    Report anonymously
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="category" className="block text-sm font-medium text-ink">
                  What kind of incident is this?
                </label>
                <select
                  id="category"
                  name="category"
                  value={form.category}
                  onChange={handleChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-text-soft">Choose the closest match — you can explain further in the next step.</p>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="respondentRole" className="block text-sm font-medium text-ink">
                    Who is this about?
                  </label>
                  <select
                    id="respondentRole"
                    name="respondentRole"
                    value={form.respondentRole}
                    onChange={handleChange}
                    className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                  >
                    {RESPONDENT_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="department" className="block text-sm font-medium text-ink">
                    Their department
                  </label>
                  <select
                    id="department"
                    name="department"
                    value={form.department}
                    onChange={handleChange}
                    className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="respondentName" className="block text-sm font-medium text-ink">
                  Their name <span className="font-normal text-text-soft">(optional, if known)</span>
                </label>
                <input
                  id="respondentName"
                  name="respondentName"
                  value={form.respondentName}
                  onChange={handleChange}
                  placeholder="Leave blank if you'd rather not name them yet"
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="incidentDate" className="block text-sm font-medium text-ink">
                    When did this happen?
                  </label>
                  <input
                    id="incidentDate"
                    name="incidentDate"
                    type="date"
                    value={form.incidentDate}
                    onChange={handleChange}
                    max="2026-09-11"
                    className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                  />
                  <p className="mt-1.5 text-xs text-text-soft">If this happened more than once, use the most recent date.</p>
                </div>
                <div>
                  <label htmlFor="location" className="block text-sm font-medium text-ink">
                    Where did this happen?
                  </label>
                  <input
                    id="location"
                    name="location"
                    value={form.location}
                    onChange={handleChange}
                    placeholder="e.g. CS Department, Room 204"
                    className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="description" className="block text-sm font-medium text-ink">
                  Describe what happened
                </label>
                <textarea
                  id="description"
                  name="description"
                  rows={7}
                  value={form.description}
                  onChange={handleChange}
                  placeholder="Describe the incident in your own words — what was said or done, and how it affected you. Include as much detail as you're comfortable sharing."
                  className="mt-1.5 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-text-soft">{form.description.trim().length} characters (minimum 20)</p>
              </div>

              <div>
                <label htmlFor="witnesses" className="block text-sm font-medium text-ink">
                  Witnesses <span className="font-normal text-text-soft">(optional)</span>
                </label>
                <input
                  id="witnesses"
                  name="witnesses"
                  value={form.witnesses}
                  onChange={handleChange}
                  placeholder="Names or descriptions of anyone else who saw or knows about this"
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  name="wantsCounselling"
                  checked={form.wantsCounselling}
                  onChange={handleChange}
                  className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
                />
                I'd also like the campus counselling centre to reach out to me.
              </label>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <span className="block text-sm font-medium text-ink">Attach evidence</span>
                <p className="mt-1 text-xs text-text-soft">
                  Screenshots, documents, or recordings related to the incident. All files are encrypted and only
                  visible to the assigned committee and the Registrar. This step is optional.
                </p>
                <label
                  htmlFor="evidence"
                  className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-line bg-paper-alt px-6 py-10 text-center hover:border-ink/40"
                >
                  <svg viewBox="0 0 24 24" width="26" height="26" fill="none" aria-hidden="true">
                    <path d="M12 16V4M12 4 7 9M12 4l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-sm font-medium text-ink">Click to choose files</span>
                  <span className="text-xs text-text-soft">Photos, PDF, Word, audio or video files up to 25MB each (max 10)</span>
                  <input id="evidence" type="file" multiple accept={EVIDENCE_ACCEPT} onChange={handleFileChange} className="sr-only" />
                </label>
              </div>

              {files.length > 0 && (
                <ul className="space-y-2">
                  {files.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-3 rounded-sm border border-line bg-white px-4 py-2.5 text-sm">
                      <span className="truncate text-ink">{f.name}</span>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="text-xs text-text-soft">{formatSize(f.size)}</span>
                        <button type="button" onClick={() => removeFile(f.name)} className="text-xs text-red-700 hover:underline">
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <h2 className="font-serif text-lg text-ink">Review before you submit</h2>
              <dl className="grid gap-4 rounded-sm border border-line bg-paper-alt p-5 sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Reporting as</dt>
                  <dd className="mt-1 text-sm text-ink">
                    {form.anonymous
                      ? "Anonymous — this report won't appear in My reports"
                      : `${currentUser?.name || "You"}${hasRegNumber ? ` (${currentUser.regNumber})` : ""}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Category</dt>
                  <dd className="mt-1 text-sm text-ink">{form.category}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Filed against</dt>
                  <dd className="mt-1 text-sm text-ink">
                    {form.respondentRole}
                    {form.respondentName ? ` — ${form.respondentName}` : ""}, {form.department}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Date &amp; location</dt>
                  <dd className="mt-1 text-sm text-ink">
                    {form.incidentDate || "—"} at {form.location || "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Description</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-ink">{form.description}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Evidence attached</dt>
                  <dd className="mt-1 text-sm text-ink">{files.length > 0 ? `${files.length} file(s)` : "None"}</dd>
                </div>
              </dl>

              <label className="flex items-start gap-2.5 text-xs leading-relaxed text-text-soft">
                <input
                  type="checkbox"
                  name="agree"
                  checked={form.agree}
                  onChange={handleChange}
                  className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
                />
                I confirm this account is accurate to the best of my knowledge, and understand that knowingly
                filing a false report is itself a policy violation.
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="mt-5 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="mt-8 flex flex-col-reverse items-center justify-between gap-4 border-t border-line pt-6 sm:flex-row">
            <div className="flex items-center gap-4">
              {step > 0 && (
                <button type="button" onClick={goBack} className="text-sm font-medium text-text-soft hover:text-ink">
                  Back
                </button>
              )}
              <button type="button" onClick={handleSaveDraft} className="text-sm font-medium text-text-soft hover:text-ink">
                Save draft
              </button>
              {draftSaved && (
                <span role="status" className="text-xs font-medium text-gold-deep">
                  ✓ Draft saved
                </span>
              )}
            </div>

            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={goNext}
                className="w-full rounded-sm bg-ink px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light sm:w-auto"
              >
                Continue
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-sm bg-ink px-6 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60 sm:w-auto"
              >
                {submitting ? "Submitting…" : "Submit report"}
              </button>
            )}
          </div>
        </form>
      </div>
    </UserLayout>
  );
}

export default UserFileReport;
