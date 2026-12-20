import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { colors } from "../theme";

/**
 * iOS in-app viewer for downloaded files. WKWebView renders PDFs (every
 * page, scrollable, pinch-zoom), images, text, CSV/JSON, audio and video
 * natively from the local file. Android uses the system viewer instead.
 */
export default function FilePreviewModal({ file, onShare, onClose }) {
  const folderUri = file ? file.uri.slice(0, file.uri.lastIndexOf("/") + 1) : undefined;
  return (
    <Modal visible={Boolean(file)} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
            <Text style={styles.headerButton}>Done</Text>
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {file?.name}
          </Text>
          <Pressable onPress={onShare} hitSlop={12} accessibilityRole="button">
            <Text style={[styles.headerButton, styles.share]}>Share</Text>
          </Pressable>
        </View>
        {file ? (
          <WebView
            source={{ uri: file.uri }}
            originWhitelist={["*"]}
            allowingReadAccessToURL={folderUri}
            allowFileAccess
            allowsInlineMediaPlayback
            style={styles.web}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: 12,
  },
  title: { flex: 1, textAlign: "center", fontSize: 15, fontWeight: "600", color: colors.ink },
  headerButton: { fontSize: 16, color: colors.goldDeep, fontWeight: "500" },
  share: { fontWeight: "600" },
  web: { flex: 1, backgroundColor: colors.white },
});
