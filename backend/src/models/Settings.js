const { Schema, model } = require("mongoose");

// A single-document collection (there is only ever one Settings record —
// enforced via the fixed singletonKey — mirroring the frontend's single
// settingsService store).
const settingsSchema = new Schema(
  {
    singletonKey: { type: String, default: "global", unique: true },
    categories: { type: [String], default: [] },
    departments: { type: [String], default: [] },
    departmentsVersion: { type: Number }, // see DEPARTMENTS_VERSION in settings.service.js
    policyVersion: { type: Number }, // see POLICY_VERSION in settings.service.js
    sla: {
      investigationDays: { type: Number, default: 30 },
      appealDays: { type: Number, default: 30 }, // HEC Policy (Revised 2025) §11; AJK Act s.6
      reminderDays: { type: Number, default: 5 },
    },
    notifications: {
      emailOnNewComplaint: { type: Boolean, default: true },
      emailOnOverdue: { type: Boolean, default: true },
      weeklyDigest: { type: Boolean, default: true },
      smsForHighPriority: { type: Boolean, default: false },
    },
    institution: {
      name: { type: String, default: "University of Kotli, Azad Jammu & Kashmir" },
      supportEmail: { type: String, default: "hrs.support@uok.edu.pk" },
      counsellingContact: { type: String, default: "+92 5827 960 100" },
      policyReference: { type: String, default: "HEC Policy on Protection Against Harassment in HEIs (Revised 2025)" },
    },
  },
  { timestamps: true }
);

module.exports = model("Settings", settingsSchema);
