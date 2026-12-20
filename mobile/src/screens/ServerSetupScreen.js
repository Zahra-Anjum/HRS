import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import BrandHeader from "../components/BrandHeader";
import { normalizeServerUrl, testServer } from "../services/serverStore";
import { colors, fonts, radius } from "../theme";

/**
 * Asks where the HRS UOK web frontend is running. Shown on first launch
 * (when app.json has no `extra.webAppUrl`) and from the connection-error
 * screen. The address is checked before it's saved.
 */
export default function ServerSetupScreen({ initialUrl, canCancel, onCancel, onConnected }) {
  const [value, setValue] = useState(initialUrl || "");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  async function connect() {
    const url = normalizeServerUrl(value);
    if (!url) {
      setError("Enter an address like http://192.168.1.5:5173");
      return;
    }
    setError("");
    setChecking(true);
    const result = await testServer(url);
    setChecking(false);

    if (!result.siteOk) {
      setError(result.error || "Couldn't connect to that address.");
      return;
    }
    if (!result.apiOk) {
      Alert.alert(
        "Website found, API not reachable",
        "The HRS UOK site loaded, but its API didn't answer at this address. If you're running it locally, start it with `npm run dev:mobile` (not `npm run dev`) and make sure the backend is running. If your API is hosted separately, you can continue.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Continue anyway", onPress: () => onConnected(url) },
        ]
      );
      return;
    }
    onConnected(url);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <BrandHeader />

          <Text style={styles.title}>Connect to the reporting server</Text>
          <Text style={styles.lead}>
            Enter the address where the HRS UOK website is running. The app opens the same confidential reporting
            system you use in the browser.
          </Text>

          <Text style={styles.label}>Server address</Text>
          <TextInput
            value={value}
            onChangeText={(text) => {
              setValue(text);
              if (error) setError("");
            }}
            placeholder="http://192.168.1.5:5173"
            placeholderTextColor={colors.textSoft}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={connect}
            editable={!checking}
            style={[styles.input, error && styles.inputError]}
            accessibilityLabel="Server address"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={connect}
            disabled={checking}
            style={({ pressed }) => [styles.primary, (pressed || checking) && styles.primaryPressed]}
            accessibilityRole="button"
          >
            {checking ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.primaryText}>Connect</Text>}
          </Pressable>

          {canCancel ? (
            <Pressable onPress={onCancel} style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.6 }]}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          ) : null}

          <View style={styles.help}>
            <Text style={styles.helpTitle}>Running it on your computer?</Text>
            <Text style={styles.helpStep}>1. In the project folder run  npm run dev:mobile</Text>
            <Text style={styles.helpStep}>
              2. Copy the "Network" address it prints, e.g. http://192.168.1.5:5173
            </Text>
            <Text style={styles.helpStep}>3. Keep your phone on the same Wi-Fi as the computer.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: 24, paddingTop: 36 },
  title: { fontFamily: fonts.serif, fontSize: 26, fontWeight: "600", color: colors.ink, marginTop: 36, letterSpacing: -0.3 },
  lead: { fontSize: 15, lineHeight: 22, color: colors.textSoft, marginTop: 8 },
  label: {
    fontSize: 12,
    color: colors.textSoft,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginTop: 28,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 14 : 11,
    fontSize: 16,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 13, marginTop: 8, lineHeight: 18 },
  primary: {
    marginTop: 20,
    backgroundColor: colors.ink,
    borderRadius: radius.sm,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryPressed: { backgroundColor: colors.inkLight },
  primaryText: { color: colors.paper, fontSize: 16, fontWeight: "600" },
  secondary: { paddingVertical: 14, alignItems: "center" },
  secondaryText: { color: colors.goldDeep, fontSize: 15, fontWeight: "500" },
  help: {
    marginTop: 32,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.paperAlt,
    borderLeftWidth: 3,
    borderLeftColor: colors.gold,
  },
  helpTitle: { fontSize: 14, fontWeight: "600", color: colors.ink, marginBottom: 8 },
  helpStep: { fontSize: 13, lineHeight: 20, color: colors.textSoft, marginTop: 2 },
});
