const { Schema, model } = require("mongoose");

// The Registrar assigns a case to individual committee members — people who
// created an HRS account as a "Committee member". This sits alongside the
// existing committee-level assignment (Complaint.committee): the committee
// owns the inquiry, these are the named members personally handling it.
//
// Records are never deleted: removing a member sets `removedAt`, so the
// history of who handled a case stays auditable (HEC Sec. 7).
const caseAssignmentSchema = new Schema(
  {
    complaint: { type: Schema.Types.ObjectId, ref: "Complaint", required: true },
    caseId: { type: String, required: true },
    member: { type: Schema.Types.ObjectId, ref: "User", required: true },
    memberName: { type: String, required: true },
    note: { type: String }, // optional instruction from the Registrar
    assignedBy: { type: Schema.Types.ObjectId, ref: "User" },
    assignedByName: { type: String, required: true },
    assignedAt: { type: Date, default: Date.now },
    removedAt: { type: Date },
    removedByName: { type: String },
  },
  { timestamps: true }
);

caseAssignmentSchema.index({ complaint: 1, member: 1 });
caseAssignmentSchema.index({ member: 1, removedAt: 1 });

module.exports = model("CaseAssignment", caseAssignmentSchema);
