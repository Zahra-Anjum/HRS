import { Image, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";

const seal = require("../../assets/university-logo.png");

/** University seal + "HRS UOK" wordmark, matching the web app's Logo component. */
export default function BrandHeader({ compact = false }) {
  const size = compact ? 44 : 64;
  return (
    <View style={styles.row}>
      <View style={[styles.sealFrame, { width: size, height: size, borderRadius: size / 2 }]}>
        {/* The PNG has a little white margin baked in; scale past the circle like the web does. */}
        <Image source={seal} style={{ width: size * 1.12, height: size * 1.12 }} resizeMode="cover" />
      </View>
      <View>
        <Text style={[styles.title, compact && { fontSize: 18 }]}>HRS UOK</Text>
        <Text style={styles.subtitle}>UNIVERSITY OF KOTLI</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  sealFrame: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  title: { fontFamily: fonts.serif, fontSize: 22, fontWeight: "600", color: colors.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 11, color: colors.textSoft, letterSpacing: 1.5, marginTop: 2 },
});
