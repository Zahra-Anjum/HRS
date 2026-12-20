const Counter = require("../models/Counter");

/**
 * Generates the next case id in the "HRS-<year>-<seq>" format used
 * throughout the UI (e.g. HRS-2026-0129), atomically via a Mongo counter
 * document so concurrent complaint submissions never collide.
 */
async function nextCaseId() {
  const year = new Date().getFullYear();
  const key = `complaint:${year}`;
  const counter = await Counter.findOneAndUpdate(
    { key },
    { $inc: { seq: 1 } },
    { returnDocument: "after", upsert: true }
  );
  return `HRS-${year}-${String(counter.seq).padStart(4, "0")}`;
}

module.exports = { nextCaseId };
