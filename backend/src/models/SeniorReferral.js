const { Schema, model } = require("mongoose");

// A complaint forwarded to a senior university office (Vice Chancellor or
// Registrar) — one record per case per office.
//
// Kept in its own collection rather than on the Complaint, so nothing about
// the referral (the sensitivity reasons, the office's remarks) ever reaches
// the complainant's "My reports" view or an HOD's department view, which
// both read the Complaint document directly.
//
// Records are never deleted: forwarding is one-way (a case is never
// "un-forwarded" when its priority drops), so the oversight trail stays
// auditable (HEC Sec. 7).

const OFFICES = Object.freeze({ VC: "Vice Chancellor", REGISTRAR: "Registrar" });

const remarkSchema = new Schema(
  {
    byId: { type: Schema.Types.ObjectId, ref: "User" },
    byName: { type: String, required: true },
    byRole: { type: String, required: true },
    text: { type: String, required: true },
    date: { type: Date, default: Date.now },
  },
  { _id: true }
);

const triggerSchema = new Schema(
  {
    // filed | priority_raised | overdue | appeal | escalated | status_changed | manual | backfill
    type: { type: String, required: true },
    reason: { type: String, required: true },
    byName: { type: String, default: "System" },
    date: { type: Date, default: Date.now },
  },
  { _id: false }
);

const seniorReferralSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true },
    office: { type: String, enum: Object.values(OFFICES), required: true },

    // Sensitivity at the time of the latest (re-)assessment.
    sensitivityLevel: { type: String, enum: ["Standard", "Sensitive", "Critical"], required: true },
    sensitivityScore: { type: Number, default: 0 },
    sensitivityReasons: { type: [String], default: [] },
    priorityAtForwarding: { type: String },

    reason: { type: String, required: true }, // why this office received it (first forwarding)
    triggers: { type: [triggerSchema], default: [] }, // every event that (re-)forwarded it
    forwardedAt: { type: Date, default: Date.now },
    lastForwardedAt: { type: Date, default: Date.now },

    acknowledgedAt: { type: Date },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: "User" },
    acknowledgedByName: { type: String },

    remarks: { type: [remarkSchema], default: [] },

    // Set when the forwarding rules no longer send this case to the office
    // (e.g. after switching to "high-profile only"). Kept for the audit
    // trail but hidden from the office; cleared if the case qualifies again.
    retiredAt: { type: Date },
    retiredReason: { type: String },
  },
  { timestamps: true }
);

seniorReferralSchema.index({ complaint: 1, office: 1 }, { unique: true });
seniorReferralSchema.index({ office: 1, acknowledgedAt: 1 });
seniorReferralSchema.index({ caseId: 1 });

seniorReferralSchema.statics.OFFICES = OFFICES;

module.exports = model("SeniorReferral", seniorReferralSchema);
module.exports.OFFICES = OFFICES;
