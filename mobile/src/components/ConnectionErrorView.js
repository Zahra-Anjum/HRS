import { Pressable, StyleSheet, Text, View } from "react-native";
import BrandHeader from "./BrandHeader";
import { colors, fonts, radius } from "../theme";

/** Shown over the WebView when the site can't be loaded at all. */
export default function ConnectionErrorView({ serverUrl, offline, description, onRetry, onChangeServer }) {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <BrandHeader compact />
        <Text style={styles.title}>{offline ? "You're offline" : "Can't reach HRS UOK"}</Text>
        <Text style={styles.body}>
          {offline
            ? "Connect to Wi-Fi or mobile data and the app will reload automatically."
            : "The app couldn't load the reporting site. Check that the server is running and that this phone can reach it."}
        </Text>
        {!offline && (
          <View style={styles.addressBox}>
            <Text style={styles.addressLabel}>Server address</Text>
            <Text style={styles.address} selectable>
              {serverUrl}
            </Text>
            {description ? <Text style={styles.detail}>{description}</Text> : null}
          </View>
        )}
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>Try again</Text>
        </Pressable>
        <Pressable
          onPress={onChangeServer}
          style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
        >
          <Text style={styles.secondaryText}>Change server address</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.paper,
    justifyContent: "center",
    padding: 20,
    zIndex: 20,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
  },
  title: { fontFamily: fonts.serif, fontSize: 22, fontWeight: "600", color: colors.ink, marginTop: 22 },
  body: { fontSize: 14, lineHeight: 21, color: colors.textSoft, marginTop: 8 },
  addressBox: {
    marginTop: 16,
    backgroundColor: colors.paperAlt,
    borderRadius: radius.md,
    padding: 12,
  },
  addressLabel: { fontSize: 11, color: colors.textSoft, letterSpacing: 0.8, textTransform: "uppercase" },
  address: { fontSize: 14, color: colors.ink, marginTop: 4, fontWeight: "500" },
  detail: { fontSize: 12, color: colors.textSoft, marginTop: 6 },
  primary: {
    marginTop: 20,
    backgroundColor: colors.ink,
    borderRadius: radius.sm,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryPressed: { backgroundColor: colors.inkLight },
  primaryText: { color: colors.paper, fontSize: 15, fontWeight: "600" },
  secondary: { paddingVertical: 14, alignItems: "center" },
  secondaryText: { color: colors.goldDeep, fontSize: 14, fontWeight: "500" },
});
