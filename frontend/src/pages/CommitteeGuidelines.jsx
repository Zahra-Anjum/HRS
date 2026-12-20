import { useEffect, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import { getGuidelineSections, getFaqItems } from "../services/guidelinesService.js";

function FaqItem({ item }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-line py-4 last:border-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 text-left"
      >
        <span className="text-sm font-medium text-ink">{item.q}</span>
        <span className="shrink-0 text-lg text-text-soft">{open ? "−" : "+"}</span>
      </button>
      {open && <p className="mt-2.5 text-sm leading-relaxed text-text-soft">{item.a}</p>}
    </div>
  );
}

function CommitteeGuidelines() {
  const [sections, setSections] = useState([]);
  const [faqItems, setFaqItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getGuidelineSections(), getFaqItems()]).then(([sectionData, faqData]) => {
      if (cancelled) return;
      setSections(sectionData);
      setFaqItems(faqData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <CommitteeLayout active="guidelines" title="Inquiry guidelines">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading guidelines…</div>
      </CommitteeLayout>
    );
  }

  return (
    <CommitteeLayout
      active="guidelines"
      title="Inquiry guidelines"
      subtitle="How Inquiry Committee members are expected to run a fair, timely investigation under the HEC Policy on Protection Against Harassment (Revised 2025)."
    >
      <div className="rounded-sm border border-line bg-paper-alt p-6">
        <p className="text-sm leading-relaxed text-ink">
          These guidelines summarise the university's procedure for committee members. They don't replace the
          full policy document — download it below if you need the complete text, including definitions and
          sanction guidelines.
        </p>
        <button
          type="button"
          className="mt-4 inline-flex items-center gap-2 rounded-sm border border-ink px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
        >
          Download full policy (PDF)
        </button>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {sections.map((section) => (
          <div key={section.title} className="rounded-sm border border-line bg-paper p-6">
            <h2 className="font-serif text-lg text-ink">{section.title}</h2>
            <ul className="mt-4 space-y-3">
              {section.points.map((point, i) => (
                <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-text-soft">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-sm border border-line bg-paper p-6">
        <h2 className="font-serif text-lg text-ink">Frequently asked by committee members</h2>
        <div className="mt-4">
          {faqItems.map((item) => (
            <FaqItem key={item.q} item={item} />
          ))}
        </div>
      </div>
    </CommitteeLayout>
  );
}

export default CommitteeGuidelines;
