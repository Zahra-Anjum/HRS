const GuidelineSection = require("../models/GuidelineSection");
const FaqItem = require("../models/FaqItem");

async function getGuidelineSections() {
  return GuidelineSection.find().sort({ order: 1 }).lean();
}

async function getFaqItems() {
  return FaqItem.find().sort({ order: 1 }).lean();
}

module.exports = { getGuidelineSections, getFaqItems };
