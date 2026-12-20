const { Schema, model } = require("mongoose");

// A message the inquiry committee sends to the person who filed a complaint
// (the complainant) during the investigation — e.g. a request for more
// information or a hearing notice — plus the replies on that thread.
//
// If the complainant switched off "Allow the committee to contact me
// directly" (Settings → Privacy), the message is HELD until the Registrar
// forwards it, matching that setting's promise that "all communication is
// routed through the Registrar".

const MESSAGE_KINDS = Object.freeze({
  INFO_REQUEST: "info_request",
  HEARING_NOTICE: "hearing_notice",
  UPDATE: "update",
  GENERAL: "general",
});

const DELIVERY = Object.freeze({
  DELIVERED: "delivered",
  HELD_FOR_ADMIN: "held_for_admin",
});

const replySchema = new Schema(
  {
    from: { type: String, enum: ["complainant", "committee", "admin"], required: true },
    name: { type: String, required: true },
    body: { type: String, required: true },
    date: { type: Date, default: Date.now },
  },
  { _id: false }
);

const caseMessageSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true },
    committee: { type: String, required: true },
    // The complainant's account — or none, for an anonymous report, whose
    // reporter reads the message on the follow-up page with their code.
    recipient: { type: Schema.Types.ObjectId, ref: "User", default: null },
    toAnonymous: { type: Boolean, default: false },

    sender: { type: Schema.Types.ObjectId, ref: "User" },
    senderName: { type: String, required: true },
    senderRole: { type: String, required: true },

    kind: { type: String, enum: Object.values(MESSAGE_KINDS), default: MESSAGE_KINDS.GENERAL },
    subject: { type: String, required: true },
    body: { type: String, required: true },
    hearing: {
      date: { type: Date },
      location: { type: String },
    },
    respondBy: { type: Date },

    delivery: { type: String, enum: Object.values(DELIVERY), default: DELIVERY.DELIVERED },
    deliveredAt: { type: Date },
    forwardedByName: { type: String }, // admin who passed on a held message

    unreadByComplainant: { type: Boolean, default: true },
    unreadByCommittee: { type: Boolean, default: false },
    firstReadAt: { type: Date }, // when the complainant first opened it

    replies: { type: [replySchema], default: [] },
  },
  { timestamps: true }
);

caseMessageSchema.index({ complaint: 1, createdAt: -1 });
caseMessageSchema.index({ recipient: 1, delivery: 1, createdAt: -1 });

caseMessageSchema.set("toJSON", {
  transform: (_d, r) => {
    r.id = String(r._id);
    delete r._id;
    delete r.__v;
    return r;
  },
});

const CaseMessage = model("CaseMessage", caseMessageSchema);
CaseMessage.MESSAGE_KINDS = MESSAGE_KINDS;
CaseMessage.DELIVERY = DELIVERY;

module.exports = CaseMessage;
