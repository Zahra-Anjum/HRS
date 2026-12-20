const { Schema, model } = require("mongoose");

const guidelineSectionSchema = new Schema(
  {
    order: { type: Number, required: true },
    title: { type: String, required: true },
    points: { type: [String], required: true },
  },
  { timestamps: true }
);

module.exports = model("GuidelineSection", guidelineSectionSchema);
