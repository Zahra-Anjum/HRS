const { Schema, model } = require("mongoose");

// A single-use, expiring link a committee member sends to one witness so
// they can give a written statement without having an HRS account.
//
// Only a SHA-256 hash of the link's secret token is stored, so a database
// leak can't be turned into working links. The raw link is shown to the
// committee member exactly once, when it's created.
const witnessStatementSchema = new Schema(
  {
    name: { type: String, required: true },
    contact: { type: String }, // phone or email, optional — for follow-up only
    relation: { type: String }, // "Fellow student", "Faculty member", ...
    text: { type: String, required: true },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const witnessLinkSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true }, // HRS-2026-0128, for display/audit
    committee: { type: String, required: true }, // committee that issued it

    tokenHash: { type: String, required: true, unique: true },
    witnessLabel: { type: String }, // who it was meant for, e.g. "Lab partner" — internal only
    note: { type: String }, // short message from the committee, shown to the witness

    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, required: true },
    expiresAt: { type: Date, required: true },

    openedAt: { type: Date }, // first time the witness opened the link
    revokedAt: { type: Date },
    revokedByName: { type: String },

    statement: { type: witnessStatementSchema, default: undefined },
  },
  { timestamps: true }
);

witnessLinkSchema.index({ complaint: 1, createdAt: -1 });

witnessLinkSchema.set("toJSON", {
  transform: (_d, r) => {
    r.id = String(r._id);
    delete r._id;
    delete r.__v;
    delete r.tokenHash;
    return r;
  },
});

module.exports = model("WitnessLink", witnessLinkSchema);
