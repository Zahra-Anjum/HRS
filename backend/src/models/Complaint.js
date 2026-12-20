const { Schema, model } = require("mongoose");
const { ALL_COMPLAINT_STATUSES, PRIORITY, COMPLAINT_STATUS, UNASSIGNED_COMMITTEE } = require("../config/constants");

const timelineEntrySchema = new Schema(
  { date: { type: Date, default: Date.now }, actor: { type: String, required: true }, note: { type: String, required: true } },
  { _id: false }
);

const evidenceItemSchema = new Schema(
  {
    label: { type: String, required: true }, // display label, e.g. "Screenshot bundle (4 files)"
    url: { type: String }, // storage location (S3 key / local path) if a real file was uploaded
    uploadedAt: { type: Date, default: Date.now },
    // Present only when an actual file was uploaded (see evidence.service.js).
    fileId: { type: String },
    storedName: { type: String }, // encrypted file name on disk
    mimeType: { type: String },
    size: { type: Number },
  },
  { _id: false }
);

const complaintSchema = new Schema(
  {
    caseId: { type: String, required: true, unique: true },
    category: { type: String, required: true },
    department: { type: String, required: true },

    filedBy: {
      anonymous: { type: Boolean, default: false },
      user: { type: Schema.Types.ObjectId, ref: "User", default: null },
      regNumber: { type: String, default: null },
      name: { type: String, default: null },
    },
    // Anonymous reports: the reporter gets a follow-up code when filing (shown
    // once). Only its hash is stored. With the case ID and the code they can
    // check progress and read/reply to committee messages without an account.
    followUp: {
      codeHash: { type: String, select: false },
      issuedAt: { type: Date },
      lastUsedAt: { type: Date },
    },
    // Deadline reminder already emailed for this deadline (HEC Sec. 5).
    reminder: {
      sentAt: { type: Date },
      forDeadline: { type: Date },
    },
    filedAgainst: {
      role: { type: String, required: true }, // Fellow student / Faculty member / HOD / Staff member / Visiting lecturer
      name: { type: String, default: "Withheld pending inquiry" },
      user: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },

    dateFiled: { type: Date, default: Date.now },
    deadline: { type: Date, required: true }, // HEC Sec. 5 — computed at creation from SLA
    decisionDate: { type: Date }, // set when status moves to Resolved — starts the appeal clock

    status: { type: String, enum: ALL_COMPLAINT_STATUSES, default: COMPLAINT_STATUS.PENDING_REVIEW },
    priority: { type: String, enum: Object.values(PRIORITY), default: PRIORITY.MEDIUM },
    committee: { type: String, default: UNASSIGNED_COMMITTEE }, // committee name, matches Committee.name
    caseOutcomeCode: { type: String }, // in_progress | decision_pending | escalate | upheld | no_violation
    outcome: { type: String }, // human-readable outcome text once resolved

    description: { type: String, required: true },
    evidence: { type: [evidenceItemSchema], default: [] },
    timeline: { type: [timelineEntrySchema], default: [] },

    // Who made the decision: how many committee members, with their
    // designations and committee roles. Set when the decision is recorded.
    decidedBy: {
      type: new Schema(
        {
          count: { type: Number },
          method: { type: String }, // "unanimous-panel" (3-member review) | "member-report" (one member's report)
          round: { type: Number },
          committee: { type: String },
          decidedAt: { type: Date },
          members: {
            type: [new Schema({ name: String, designation: String, committeeRole: String, department: String }, { _id: false })],
            default: undefined,
          },
          // Majority decisions (HEC §8.7): the member(s) who disagreed, and why.
          dissent: {
            type: [new Schema({ name: String, designation: String, committeeRole: String, reason: String }, { _id: false })],
            default: undefined,
          },
          panelSize: { type: Number },
        },
        { _id: false }
      ),
      default: undefined,
    },

    appeal: {
      filed: { type: Boolean, default: false },
      filedAt: { type: Date },
      filedBy: { type: String }, // "complainant" | "respondent"
      reason: { type: String },
    },
  },
  { timestamps: true }
);

complaintSchema.index({ status: 1 });
complaintSchema.index({ department: 1 });
complaintSchema.index({ category: 1 });
complaintSchema.index({ committee: 1 });
complaintSchema.index({ "filedBy.user": 1 });
complaintSchema.index({ "followUp.codeHash": 1 }, { sparse: true });

complaintSchema.set("toJSON", { transform: (_d, r) => { delete r.__v; return r; } });

module.exports = model("Complaint", complaintSchema);
