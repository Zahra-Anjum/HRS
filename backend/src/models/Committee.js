const { Schema, model } = require("mongoose");

const memberSchema = new Schema(
  {
    name: { type: String, required: true },
    role: { type: String, required: true }, // e.g. "Chairperson", "Member", "Member (Student Affairs)"
    department: { type: String, default: "—" },
    user: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false }
);

const committeeSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    scope: { type: String, required: true }, // departments covered, or "University-wide"
    chair: { type: String, required: true },
    formed: { type: Date, default: Date.now },
    members: {
      type: [memberSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "A committee must have at least one member.",
      },
    },
    isSeniorReviewPanel: { type: Boolean, default: false },
    // HEC Policy (Revised 2025) §7.2: the Vice Chancellor appoints the
    // committee and its Chair. The Registrar records the appointment order here.
    appointedBy: { type: String, default: "Vice Chancellor" },
    appointmentRef: { type: String }, // notification / order number
    appointmentDate: { type: Date },
  },
  { timestamps: true }
);

// Derived, not stored — computed on read so it can never drift from the
// actual complaint records.
committeeSchema.virtual("activeCases", { ref: "Complaint", localField: "name", foreignField: "committee", count: true });

committeeSchema.set("toJSON", { virtuals: true, transform: (_d, r) => { delete r.__v; delete r._id; return r; } });

module.exports = model("Committee", committeeSchema);
