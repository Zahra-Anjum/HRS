const { Schema, model } = require("mongoose");

// Every sensitive state change (status change, committee assignment,
// appeal, user suspension, ...) is recorded here. HEC Sec. 7 expects the
// process to be documentable/auditable, not just "trust the UI".
const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true }, // e.g. "complaint.status_changed"
    targetType: { type: String, required: true }, // "Complaint" | "Committee" | "User"
    targetId: { type: String, required: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

auditLogSchema.index({ targetType: 1, targetId: 1 });
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actor: 1, action: 1 }); // "has this person ever signed in?" (signIns.service)

module.exports = model("AuditLog", auditLogSchema);
