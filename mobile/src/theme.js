import { Platform } from "react-native";

// Colours mirror the web app's Tailwind theme (frontend/src/index.css) so the
// native screens and the web content read as one product.
export const colors = {
  ink: "#0d2438",
  inkLight: "#163a56",
  paper: "#f5f8fa",
  paperAlt: "#eaf1f4",
  gold: "#0f8f86", // the web theme calls its teal accent "gold"
  goldDeep: "#0b6b64",
  goldLight: "#7fd9d1",
  line: "#d7e2e8",
  text: "#1e2c38",
  textSoft: "#55707d",
  danger: "#b42318",
  white: "#ffffff",
};

export const radius = { sm: 4, md: 8, lg: 14 };

/** Headings use the same serif as the web app (Newsreader, with Georgia as its fallback). */
export const fonts = {
  serif: Platform.select({ ios: "Georgia", android: "serif", default: "serif" }),
};
