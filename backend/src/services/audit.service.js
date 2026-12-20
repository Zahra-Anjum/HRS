const AuditLog = require("../models/AuditLog");

/**
 * @param {{id?:string, name:string, role:string}} actor
 * @param {string} action
 * @param {string} targetType
 * @param {string} targetId
 * @param {object} [meta]
 */
async function record(actor, action, targetType, targetId, meta = {}) {
  return AuditLog.create({
    actor: actor?.id || null,
    actorName: actor?.name || "System",
    actorRole: actor?.role || "System",
    action,
    targetType,
    targetId: String(targetId),
    meta,
  });
}

async function history(targetType, targetId, { limit = 50 } = {}) {
  return AuditLog.find({ targetType, targetId: String(targetId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
}

module.exports = { record, history };
