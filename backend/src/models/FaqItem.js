const { Schema, model } = require("mongoose");

const faqItemSchema = new Schema(
  {
    order: { type: Number, required: true },
    question: { type: String, required: true },
    answer: { type: String, required: true },
  },
  { timestamps: true }
);

module.exports = model("FaqItem", faqItemSchema);
