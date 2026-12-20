const { Schema, model } = require("mongoose");
const { solutionContentSchema } = require("./CaseSolution");

// When the Registrar assigns a case to a committee, the case and the AI-suggested
// solution (as a PDF) go to 3 members of that committee. Each member agrees
// or disagrees (a disagreement needs a reason). If anyone disagrees, the
// proposal is revised — by the AI using the members' reasons, or edited by
// hand — and a new round starts. The final decision is recorded on the case
// only when all 3 members agree on the same proposal.
//
// Nothing here is ever deleted: rounds, votes and cancelled reviews stay as
// the audit trail (HEC Sec. 7).

const seatSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    committeeRole: { type: String }, // their role on the committee, e.g. "Chairperson"
    onCommittee: { type: Boolean, default: true }, // false = filled in from outside the committee
    seat: { type: Number, required: true }, // 1..3
    designation: { type: String }, // e.g. "Associate Professor" — from the member's profile
    department: { type: String },
    gender: { type: String }, // from the profile, only for the composition check
  },
  { _id: false }
);

const voteSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true },
    decision: { type: String, enum: ["agree", "disagree"], required: true },
    reason: { type: String },
    votedAt: { type: Date, default: Date.now },
    changed: { type: Number, default: 0 }, // how many times this member changed their vote in the round
    // The AI agent's check of a "disagree" reason (objectionCheck.service.js).
    // checking → valid | partly_valid | not_valid; "overridden" = the Registrar or
    // Chairperson accepted a reason the AI rejected; "unchecked" = checking is off.
    aiCheck: {
      type: new Schema(
        {
          status: { type: String, enum: ["checking", "valid", "partly_valid", "not_valid", "overridden", "unchecked"] },
          reason: { type: String }, // the reason that was checked (a changed reason is checked again)
          explanation: { type: String },
          acceptedPoints: { type: [String], default: undefined },
          rejectedPoints: { type: [String], default: undefined },
          legalReference: { type: String },
          source: { type: String }, // gemini | rules
          model: { type: String },
          note: { type: String },
          checkedAt: { type: Date },
          overriddenByName: { type: String },
          overrideNote: { type: String },
          incorporated: { type: Boolean },
          incorporatedInRound: { type: Number },
        },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { _id: false }
);

// Each member's personal copy of the round's PDF.
const copySchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    deliveredAt: { type: Date },
    viewedAt: { type: Date },
  },
  { _id: false }
);

const proposalSchema = new Schema(
  {
    content: { type: solutionContentSchema },
    version: { type: Number },
    source: { type: String },
    model: { type: String },
    aiNote: { type: String },
  },
  { _id: false }
);

const roundSchema = new Schema(
  {
    number: { type: Number, required: true },
    openedAt: { type: Date, default: Date.now },
    closedAt: { type: Date },
    result: { type: String, enum: ["open", "agreed", "majority", "revised", "cancelled"], default: "open" },
    proposal: { type: proposalSchema },
    revisionMode: { type: String, enum: ["initial", "ai", "manual"], default: "initial" },
    revisedByName: { type: String },
    revisionNote: { type: String },
    votes: { type: [voteSchema], default: [] },
    copies: { type: [copySchema], default: [] },
  },
  { _id: false }
);

const committeeReviewSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true },
    committee: { type: String, required: true },
    // preparing = AI solution being generated · voting = members deciding ·
    // agreed = unanimous, final decision recorded · cancelled = superseded
    status: { type: String, enum: ["preparing", "voting", "agreed", "cancelled"], default: "preparing" },
    auto: { type: Boolean, default: false }, // started automatically when the committee was assigned
    startedBy: { type: Schema.Types.ObjectId, ref: "User" },
    startedByName: { type: String, required: true },
    startedAt: { type: Date, default: Date.now },
    members: { type: [seatSchema], default: [] },
    rounds: { type: [roundSchema], default: [] },
    pendingRevision: {
      mode: { type: String },
      byName: { type: String },
      note: { type: String },
      auto: { type: Boolean }, // started by the AI agent after accepting objections
    },
    finalDecision: {
      outcomeCode: { type: String },
      outcomeLabel: { type: String },
      text: { type: String },
      decidedAt: { type: Date },
      round: { type: Number },
      // The members who agreed, with their designations, as issued.
      panel: { type: [new Schema({ name: String, designation: String, committeeRole: String }, { _id: false })], default: undefined },
      // "unanimous" (all agreed) | "majority" (HEC §8.7: decided by majority, dissent recorded)
      method: { type: String, default: "unanimous" },
      dissent: {
        type: [new Schema({ user: Schema.Types.ObjectId, name: String, designation: String, committeeRole: String, reason: String }, { _id: false })],
        default: undefined,
      },
      recordedByName: { type: String }, // who recorded a majority decision
      note: { type: String },
    },
    cancelledAt: { type: Date },
    cancelledByName: { type: String },
    cancelledReason: { type: String },
  },
  { timestamps: true, optimisticConcurrency: true }
);

committeeReviewSchema.index({ complaint: 1, status: 1 });
committeeReviewSchema.index({ "members.user": 1, status: 1 });

module.exports = model("CommitteeReview", committeeReviewSchema);
