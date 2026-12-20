import { Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius } from "../theme";

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindLabel(mimeType = "") {
  if (mimeType === "application/pdf") return "PDF document";
  if (mimeType === "text/csv") return "Spreadsheet (CSV)";
  if (mimeType === "application/json") return "Data file (JSON)";
  if (mimeType.startsWith("image/")) return "Photo";
  if (mimeType.startsWith("video/")) return "Video";
  if (mimeType.startsWith("audio/")) return "Audio recording";
  if (mimeType === "text/plain") return "Text file";
  return "File";
}

function Action({ label, hint, onPress, primary, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.action,
        primary && styles.actionPrimary,
        pressed && (primary ? styles.actionPrimaryPressed : styles.actionPressed),
        disabled && { opacity: 0.5 },
      ]}
    >
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
      {hint ? <Text style={[styles.actionHint, primary && { color: colors.goldLight }]}>{hint}</Text> : null}
    </Pressable>
  );
}

/**
 * Bottom sheet shown when the web app downloads a file: progress while the
 * file streams over from the page, then Open / Save / Share.
 */
export default function FileActionSheet({ transfer, busy, hasSavedFolder, onOpen, onSave, onShare, onClose }) {
  const insets = useSafeAreaInsets();
  const visible = Boolean(transfer);
  const ready = transfer?.phase === "ready";
  const progress = transfer?.size ? Math.min(1, (transfer.received || 0) / transfer.size) : 0;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={ready ? onClose : undefined} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.grabber} />
        {transfer ? (
          <>
            <View style={styles.fileRow}>
              <View style={styles.fileIcon}>
                <Text style={styles.fileIconText}>{(transfer.name.split(".").pop() || "").slice(0, 4).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fileName} numberOfLines={2}>
                  {transfer.name}
                </Text>
                <Text style={styles.fileMeta}>
                  {kindLabel(transfer.mimeType)}
                  {transfer.size ? ` · ${formatSize(transfer.size)}` : ""}
                </Text>
              </View>
            </View>

            {!ready ? (
              <View style={styles.progressBlock}>
                <Text style={styles.progressText}>Preparing file… {Math.round(progress * 100)}%</Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(4, progress * 100)}%` }]} />
                </View>
              </View>
            ) : (
              <View style={styles.actions}>
                <Action label="Open" hint="View it in an app on this phone" primary disabled={busy} onPress={onOpen} />
                {Platform.OS === "android" ? (
                  <>
                    <Action
                      label="Save to device"
                      hint={hasSavedFolder ? "Into the folder you chose before" : "Choose a folder, e.g. Downloads"}
                      disabled={busy}
                      onPress={() => onSave({ chooseNewFolder: false })}
                    />
                    {hasSavedFolder ? (
                      <Action label="Save to a different folder…" disabled={busy} onPress={() => onSave({ chooseNewFolder: true })} />
                    ) : null}
                    <Action label="Share" hint="Send to email, Drive, WhatsApp…" disabled={busy} onPress={onShare} />
                  </>
                ) : (
                  <Action label="Save or share" hint="Save to Files, AirDrop, Mail…" disabled={busy} onPress={onShare} />
                )}
              </View>
            )}

            <Pressable onPress={onClose} style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]}>
              <Text style={styles.cancelText}>{ready ? "Close" : "Cancel"}</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(13, 36, 56, 0.45)" },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: 16 },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  fileIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.paperAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  fileIconText: { fontSize: 11, fontWeight: "700", color: colors.ink, letterSpacing: 0.5 },
  fileName: { fontSize: 15, fontWeight: "600", color: colors.ink },
  fileMeta: { fontSize: 13, color: colors.textSoft, marginTop: 2 },
  progressBlock: { marginTop: 22, marginBottom: 6 },
  progressText: { fontSize: 13, color: colors.textSoft, marginBottom: 8 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.paperAlt, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.gold },
  actions: { marginTop: 18, gap: 8 },
  action: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  actionPressed: { backgroundColor: colors.paperAlt },
  actionPrimary: { backgroundColor: colors.ink, borderColor: colors.ink },
  actionPrimaryPressed: { backgroundColor: colors.inkLight },
  actionText: { fontSize: 15, fontWeight: "600", color: colors.ink },
  actionTextPrimary: { color: colors.paper },
  actionHint: { fontSize: 12, color: colors.textSoft, marginTop: 2 },
  cancel: { marginTop: 8, paddingVertical: 14, alignItems: "center" },
  cancelText: { fontSize: 15, color: colors.textSoft, fontWeight: "500" },
});
