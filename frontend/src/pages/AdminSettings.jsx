import { useEffect, useState } from "react";
import AdminLayout from "../components/AdminLayout.jsx";
import {
  getSettings,
  updateCategories,
  updateDepartments,
  updateSla,
  updateNotificationSettings,
  updateInstitutionDetails,
} from "../services/settingsService.js";

function SectionCard({ title, subtitle, children }) {
  return (
    <div className="rounded-sm border border-line bg-paper p-6">
      <h2 className="font-serif text-lg text-ink">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-text-soft">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

function SavedNote({ show }) {
  if (!show) return null;
  return (
    <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
      ✓ Settings saved.
    </p>
  );
}

function Toggle({ checked, onChange, label, help }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {help && <span className="mt-0.5 block text-xs text-text-soft">{help}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center">
        <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
        <span className="h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-ink" />
        <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function Chip({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper-alt px-3 py-1.5 text-xs text-ink">
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="text-text-soft hover:text-red-700">
        ×
      </button>
    </span>
  );
}

function AdminSettings() {
  const [loading, setLoading] = useState(true);

  const [categories, setCategories] = useState([]);
  const [newCategory, setNewCategory] = useState("");
  const [departments, setDepartments] = useState([]);
  const [newDepartment, setNewDepartment] = useState("");

  const [sla, setSla] = useState({ investigationDays: 30, appealDays: 30, reminderDays: 5 });
  const [notifications, setNotifications] = useState({
    emailOnNewComplaint: true,
    emailOnOverdue: true,
    weeklyDigest: true,
    smsForHighPriority: false,
  });
  const [institution, setInstitution] = useState({
    name: "",
    supportEmail: "",
    counsellingContact: "",
    policyReference: "",
  });

  const [savedGeneral, setSavedGeneral] = useState(false);
  const [savedSla, setSavedSla] = useState(false);
  const [savedNotifications, setSavedNotifications] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getSettings().then((data) => {
      if (cancelled) return;
      setCategories(data.categories);
      setDepartments(data.departments);
      setSla(data.sla);
      setNotifications(data.notifications);
      setInstitution(data.institution);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function addCategory(event) {
    event.preventDefault();
    if (!newCategory.trim() || categories.includes(newCategory.trim())) return;
    const next = [...categories, newCategory.trim()];
    setCategories(next);
    setNewCategory("");
    updateCategories(next);
  }

  function removeCategory(name) {
    const next = categories.filter((x) => x !== name);
    setCategories(next);
    updateCategories(next);
  }

  function addDepartment(event) {
    event.preventDefault();
    if (!newDepartment.trim() || departments.includes(newDepartment.trim())) return;
    const next = [...departments, newDepartment.trim()];
    setDepartments(next);
    setNewDepartment("");
    updateDepartments(next);
  }

  function removeDepartment(name) {
    const next = departments.filter((x) => x !== name);
    setDepartments(next);
    updateDepartments(next);
  }

  function handleSlaChange(event) {
    const { name, value } = event.target;
    setSla((prev) => ({ ...prev, [name]: Number(value) }));
  }

  function saveGeneral(event) {
    event.preventDefault();
    updateInstitutionDetails(institution).then(() => {
      setSavedGeneral(true);
      setTimeout(() => setSavedGeneral(false), 2500);
    });
  }

  function saveSla(event) {
    event.preventDefault();
    updateSla(sla).then(() => {
      setSavedSla(true);
      setTimeout(() => setSavedSla(false), 2500);
    });
  }

  function toggleNotification(key) {
    setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
    setSavedNotifications(false);
  }

  function saveNotifications() {
    updateNotificationSettings(notifications).then(() => {
      setSavedNotifications(true);
      setTimeout(() => setSavedNotifications(false), 2500);
    });
  }

  if (loading) {
    return (
      <AdminLayout active="settings" title="Settings" subtitle="Configure the categories, timelines, and alerts HRS UOK runs on.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading settings…</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout active="settings" title="Settings" subtitle="Configure the categories, timelines, and alerts HRS UOK runs on.">
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Complaint categories" subtitle="Shown to reporters when they file a new complaint.">
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <Chip key={c} label={c} onRemove={() => removeCategory(c)} />
            ))}
          </div>
          <form onSubmit={addCategory} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="Add a category…"
              className="flex-1 rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
            />
            <button type="submit" className="rounded-sm border border-ink px-4 py-2.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
              Add
            </button>
          </form>
        </SectionCard>

        <SectionCard title="Departments" subtitle="Used to route complaints and organise reports.">
          <div className="flex flex-wrap gap-2">
            {departments.map((d) => (
              <Chip key={d} label={d} onRemove={() => removeDepartment(d)} />
            ))}
          </div>
          <form onSubmit={addDepartment} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newDepartment}
              onChange={(e) => setNewDepartment(e.target.value)}
              placeholder="Add a department…"
              className="flex-1 rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
            />
            <button type="submit" className="rounded-sm border border-ink px-4 py-2.5 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
              Add
            </button>
          </form>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Case timelines" subtitle="Applied to every new complaint filed from today onward.">
          <form onSubmit={saveSla} className="space-y-5">
            <div>
              <label htmlFor="investigationDays" className="block text-sm font-medium text-ink">
                Investigation window (days)
              </label>
              <input
                id="investigationDays"
                name="investigationDays"
                type="number"
                min={1}
                value={sla.investigationDays}
                onChange={handleSlaChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="appealDays" className="block text-sm font-medium text-ink">
                Appeal window (days)
              </label>
              <input
                id="appealDays"
                name="appealDays"
                type="number"
                min={1}
                value={sla.appealDays}
                onChange={handleSlaChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
              {Number(sla.appealDays) < 30 && (
                <p className="mt-1.5 text-xs text-orange-800">
                  HEC Policy (Revised 2025) §11 and the AJK Act 2014 s.6 allow 30 days to appeal. A shorter window may be challenged.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="reminderDays" className="block text-sm font-medium text-ink">
                Send deadline reminder (days before due)
              </label>
              <input
                id="reminderDays"
                name="reminderDays"
                type="number"
                min={1}
                value={sla.reminderDays}
                onChange={handleSlaChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <button type="submit" className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light">
              Save timelines
            </button>
            <SavedNote show={savedSla} />
          </form>
        </SectionCard>

        <SectionCard title="Registrar notifications" subtitle="Alerts sent to the Registrar's inbox.">
          <div className="divide-y divide-line">
            <Toggle
              checked={notifications.emailOnNewComplaint}
              onChange={() => toggleNotification("emailOnNewComplaint")}
              label="New complaint filed"
              help="Email the Registrar inbox the moment a complaint is submitted."
            />
            <Toggle
              checked={notifications.emailOnOverdue}
              onChange={() => toggleNotification("emailOnOverdue")}
              label="Case overdue"
              help="Email when a case passes its investigation deadline."
            />
            <Toggle
              checked={notifications.weeklyDigest}
              onChange={() => toggleNotification("weeklyDigest")}
              label="Weekly digest"
              help="A Monday summary of open cases and upcoming deadlines."
            />
            <Toggle
              checked={notifications.smsForHighPriority}
              onChange={() => toggleNotification("smsForHighPriority")}
              label="SMS for high-priority cases"
              help="Text the Registrar for complaints marked high priority."
            />
          </div>
          <button
            type="button"
            onClick={saveNotifications}
            className="mt-4 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
          >
            Save notification settings
          </button>
          <SavedNote show={savedNotifications} />
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Institution details" subtitle="Displayed on the landing page and in outgoing emails.">
          <form onSubmit={saveGeneral} className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="institutionName" className="block text-sm font-medium text-ink">
                Institution name
              </label>
              <input
                id="institutionName"
                value={institution.name}
                onChange={(e) => setInstitution((prev) => ({ ...prev, name: e.target.value }))}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="supportEmail" className="block text-sm font-medium text-ink">
                Support email
              </label>
              <input
                id="supportEmail"
                type="email"
                value={institution.supportEmail}
                onChange={(e) => setInstitution((prev) => ({ ...prev, supportEmail: e.target.value }))}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="counsellingContact" className="block text-sm font-medium text-ink">
                Counselling centre contact
              </label>
              <input
                id="counsellingContact"
                value={institution.counsellingContact}
                onChange={(e) => setInstitution((prev) => ({ ...prev, counsellingContact: e.target.value }))}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="policyVersion" className="block text-sm font-medium text-ink">
                Policy reference
              </label>
              <input
                id="policyVersion"
                value={institution.policyReference}
                onChange={(e) => setInstitution((prev) => ({ ...prev, policyReference: e.target.value }))}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <button type="submit" className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light">
                Save institution details
              </button>
              <SavedNote show={savedGeneral} />
            </div>
          </form>
        </SectionCard>
      </div>
    </AdminLayout>
  );
}

export default AdminSettings;
