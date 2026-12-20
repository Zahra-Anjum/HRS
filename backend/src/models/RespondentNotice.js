const { Schema, model } = require("mongoose");

// The statement of charges sent to the respondent, and their written
// defence (HEC Policy (Revised 2025) §8.4; AJK Act 2014 s.4(1)): charges are
// communicated within 3 days of the written complaint, and the respondent
// has 7 days to reply in writing — otherwise the inquiry may proceed ex parte.
//
// Like a witness link, the respondent opens a private, single-use link (no
// HRS account needed). Only a SHA-256 hash of the link's token is stored.
const defenceSchema = new Schema(
  {
    name: { type: String, required: true },
    text: { type: String, required: true },
    submittedAt: { type: Date, default: Date.now },
    late: { type: Boolean, default: false }, // sent after the 7-day deadline
  },
  { _id: false }
);

const respondentNoticeSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true },
    committee: { type: String, required: true },

    tokenHash: { type: String, required: true, unique: true },
    respondentLabel: { type: String }, // who it was issued to — committee/admin only
    charges: { type: String, required: true }, // statement of allegations, written by the committee

    issuedBy: { type: Schema.Types.ObjectId, ref: "User" },
    issuedByName: { type: String, required: true },
    issuedAt: { type: Date, default: Date.now },
    chargesDueBy: { type: Date }, // complaint date + 3 days (HEC §8.4)
    defenceDueAt: { type: Date, required: true }, // issued + 7 days
    expiresAt: { type: Date, required: true }, // link closes (defence due + grace)
    emailedToAccount: { type: Boolean, default: false },

    openedAt: { type: Date }, // the respondent first read the charges
    revokedAt: { type: Date },
    revokedByName: { type: String },

    defence: { type: defenceSchema, default: undefined },
  },
  { timestamps: true }
);

respondentNoticeSchema.index({ complaint: 1, createdAt: -1 });

module.exports = model("RespondentNotice", respondentNoticeSchema);
