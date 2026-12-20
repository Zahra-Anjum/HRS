import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  ToastAndroid,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";

import ConnectionErrorView from "../components/ConnectionErrorView";
import FileActionSheet from "../components/FileActionSheet";
import FilePreviewModal from "../components/FilePreviewModal";
import ProgressBar from "../components/ProgressBar";
import { BRIDGE, buildInjectedScript } from "../bridge/injectedScript";
import {
  abortTransfer,
  appendChunk,
  beginTransfer,
  finishTransfer,
  openFileWithSystemViewer,
  saveFileToDevice,
  shareFile,
} from "../services/fileService";
import { isSameSite } from "../services/serverStore";
import { STORAGE_KEYS, USER_AGENT_SUFFIX } from "../config";
import { colors } from "../theme";

const BACK_RESPONSE_TIMEOUT_MS = 400;
const EXIT_WINDOW_MS = 2000;

function notify(message) {
  if (Platform.OS === "android") ToastAndroid.show(message, ToastAndroid.SHORT);
  else Alert.alert("", message);
}

/**
 * Hosts the HRS UOK web frontend in a WebView. Every page, form, role and
 * API call is the web app's own; this screen adds the native pieces a
 * browser would normally provide — downloads, PDF viewing, the Android back
 * button, file/camera uploads, external links, offline handling.
 */
export default function WebAppScreen({ serverUrl, onFirstContent, onChangeServer }) {
  const webRef = useRef(null);
  const [webKey, setWebKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [offline, setOffline] = useState(false);

  const canGoBackRef = useRef(false);
  const lastBackPressRef = useRef(0);
  const backRequestsRef = useRef(new Map());
  const backSeqRef = useRef(0);
  const firstContentRef = useRef(false);

  // Download sheet + iOS preview
  const [transfer, setTransfer] = useState(null); // the download shown in the sheet
  const transfersRef = useRef(new Map()); // id -> progress for every file in flight
  const [actionBusy, setActionBusy] = useState(false);
  const [hasSavedFolder, setHasSavedFolder] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);

  const injectedScript = useMemo(() => buildInjectedScript({ platform: Platform.OS }), []);

  const markFirstContent = useCallback(() => {
    if (firstContentRef.current) return;
    firstContentRef.current = true;
    onFirstContent?.();
  }, [onFirstContent]);

  const reload = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setProgress(0);
    setWebKey((k) => k + 1);
  }, []);

  // ---------------------------------------------------------------------
  // Connectivity: show the offline screen, and reload once back online.
  // ---------------------------------------------------------------------
  const loadErrorRef = useRef(null);
  useEffect(() => {
    loadErrorRef.current = loadError;
  }, [loadError]);

  useEffect(() => {
    let wasOffline = false;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const isOffline = state.isConnected === false;
      setOffline(isOffline);
      // Back online after a failed load: try again automatically.
      if (wasOffline && !isOffline && loadErrorRef.current) setTimeout(reload, 300);
      wasOffline = isOffline;
    });
    return unsubscribe;
  }, [reload]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    AsyncStorage.getItem(STORAGE_KEYS.androidSaveDirUri)
      .then((uri) => setHasSavedFolder(Boolean(uri)))
      .catch(() => {});
  }, []);

  // ---------------------------------------------------------------------
  // Android back button: let the page close an open viewer/menu/chat first,
  // then go back in history, then double-press to leave the app.
  // ---------------------------------------------------------------------
  const askPageToHandleBack = useCallback(() => {
    return new Promise((resolve) => {
      const requestId = String(++backSeqRef.current);
      const timer = setTimeout(() => {
        backRequestsRef.current.delete(requestId);
        resolve(false);
      }, BACK_RESPONSE_TIMEOUT_MS);
      backRequestsRef.current.set(requestId, (handled) => {
        clearTimeout(timer);
        backRequestsRef.current.delete(requestId);
        resolve(Boolean(handled));
      });
      webRef.current?.injectJavaScript(
        `window.__HRS_NATIVE__ && window.__HRS_NATIVE__.handleBack(${JSON.stringify(requestId)}); true;`
      );
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      const exitOrWarn = () => {
        const now = Date.now();
        if (now - lastBackPressRef.current < EXIT_WINDOW_MS) {
          BackHandler.exitApp();
        } else {
          lastBackPressRef.current = now;
          ToastAndroid.show("Press back again to exit", ToastAndroid.SHORT);
        }
      };

      if (loadError || offline) {
        exitOrWarn();
        return true;
      }

      askPageToHandleBack().then((handled) => {
        if (handled) return;
        if (canGoBackRef.current) webRef.current?.goBack();
        else exitOrWarn();
      });
      return true;
    });
    return () => subscription.remove();
  }, [askPageToHandleBack, loadError, offline]);

  // ---------------------------------------------------------------------
  // Files coming over the bridge
  // ---------------------------------------------------------------------
  const openFile = useCallback(async (file) => {
    if (Platform.OS === "android") {
      await openFileWithSystemViewer(file);
    } else {
      setPreviewFile(file);
    }
  }, []);

  const handleFileMessage = useCallback(
    (message) => {
      const { type, id } = message;
      const transfers = transfersRef.current;

      if (type === BRIDGE.FILE_START) {
        const meta = {
          id,
          phase: "receiving",
          action: message.action === "open" ? "open" : "download",
          name: String(message.name || "download"),
          mimeType: String(message.mimeType || "").split(";")[0].trim().toLowerCase(),
          size: Number(message.size) || 0,
          received: 0,
        };
        try {
          beginTransfer({ id, name: meta.name, mimeType: meta.mimeType });
        } catch {
          notify("Couldn't save that file on this phone.");
          return;
        }
        transfers.set(id, meta);
        // "open" requests (the PDF card) skip the sheet and go straight to the viewer.
        if (meta.action === "download") setTransfer({ ...meta });
        return;
      }

      const meta = transfers.get(id);
      if (!meta) return; // cancelled, or not ours — ignore late messages

      if (type === BRIDGE.FILE_CHUNK) {
        try {
          appendChunk(id, message.data);
        } catch {
          transfers.delete(id);
          abortTransfer(id);
          setTransfer((t) => (t?.id === id ? null : t));
          notify("Couldn't save that file on this phone. Is the storage full?");
          return;
        }
        meta.received += Math.floor(((message.data || "").length * 3) / 4);
        if (meta.action === "download") setTransfer((t) => (t?.id === id ? { ...meta } : t));
      } else if (type === BRIDGE.FILE_END) {
        transfers.delete(id);
        let file;
        try {
          file = finishTransfer(id);
        } catch {
          notify("Couldn't save that file on this phone.");
          return;
        }
        if (meta.action === "open") {
          openFile(file).catch(() => notify("Couldn't open that file."));
        } else {
          setTransfer((t) => (t?.id === id ? { ...meta, phase: "ready", received: meta.size, file } : t));
        }
      } else if (type === BRIDGE.FILE_ERROR) {
        transfers.delete(id);
        abortTransfer(id);
        setTransfer((t) => (t?.id === id ? null : t));
        notify(message.message || "Couldn't prepare that file.");
      }
    },
    [openFile]
  );

  const closeSheet = useCallback(() => {
    // Cancelling mid-transfer: forget it so the remaining chunks are ignored.
    if (transfer && transfer.phase === "receiving") {
      transfersRef.current.delete(transfer.id);
      abortTransfer(transfer.id);
    }
    setTransfer(null);
  }, [transfer]);

  const runSheetAction = useCallback(
    async (action) => {
      const file = transfer?.file;
      if (!file) return;
      setActionBusy(true);
      try {
        await action(file);
      } catch (err) {
        notify(err?.message || "Something went wrong with that file.");
      } finally {
        setActionBusy(false);
      }
    },
    [transfer]
  );

  const onSheetOpen = () =>
    runSheetAction(async (file) => {
      setTransfer(null);
      await openFile(file);
    });

  const onSheetShare = () => runSheetAction((file) => shareFile(file));

  const onSheetSave = ({ chooseNewFolder }) =>
    runSheetAction(async (file) => {
      const where = await saveFileToDevice(file, { chooseNewFolder });
      if (where) {
        setHasSavedFolder(true);
        setTransfer(null);
        notify(`Saved to ${where}`);
      }
    });

  // ---------------------------------------------------------------------
  // WebView callbacks
  // ---------------------------------------------------------------------
  const onMessage = useCallback(
    (event) => {
      let message;
      try {
        message = JSON.parse(event.nativeEvent.data);
      } catch {
        return;
      }
      if (!message || message.__hrs !== 1) return;

      switch (message.type) {
        case BRIDGE.READY:
          markFirstContent();
          break;
        case BRIDGE.FILE_START:
        case BRIDGE.FILE_CHUNK:
        case BRIDGE.FILE_END:
        case BRIDGE.FILE_ERROR:
          handleFileMessage(message);
          break;
        case BRIDGE.BACK_RESULT: {
          const resolve = backRequestsRef.current.get(String(message.requestId));
          resolve?.(message.handled);
          break;
        }
        case BRIDGE.OPEN_EXTERNAL:
          if (typeof message.url === "string") Linking.openURL(message.url).catch(() => {});
          break;
        case BRIDGE.TOAST:
          if (typeof message.message === "string") notify(message.message);
          break;
        default:
          break;
      }
    },
    [handleFileMessage, markFirstContent]
  );

  // Keep the app on the HRS UOK site; anything else opens outside the app.
  const onShouldStartLoadWithRequest = useCallback(
    (request) => {
      const { url, isTopFrame } = request;
      if (isTopFrame === false) return true; // iframes: PDF card, media, etc.
      if (/^(about|blob|data):/i.test(url)) return true;
      if (/^https?:/i.test(url) && isSameSite(url, serverUrl)) return true;
      Linking.openURL(url).catch(() => notify("No app on this phone can open that link."));
      return false;
    },
    [serverUrl]
  );

  const onOpenWindow = useCallback(
    ({ nativeEvent }) => {
      const url = nativeEvent.targetUrl;
      if (!url) return;
      if (isSameSite(url, serverUrl)) {
        webRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
      } else {
        Linking.openURL(url).catch(() => {});
      }
    },
    [serverUrl]
  );

  const onError = useCallback(
    (syntheticEvent) => {
      // Replace the platform's raw error page with our own screen.
      syntheticEvent.preventDefault?.();
      const { description, code } = syntheticEvent.nativeEvent || {};
      setLoadError({ description: description || (code ? `Error ${code}` : "") });
      setLoading(false);
      markFirstContent();
    },
    [markFirstContent]
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "android" ? "padding" : undefined}
        enabled={Platform.OS === "android"}
      >
        <View style={styles.flex}>
          <ProgressBar progress={progress} visible={loading && !loadError} />

          <WebView
            key={webKey}
            ref={webRef}
            source={{ uri: serverUrl }}
            style={styles.web}
            containerStyle={styles.web}
            // Bridge script: before the page's own scripts, and again after load as a safety net (it's idempotent).
            injectedJavaScriptBeforeContentLoaded={injectedScript}
            injectedJavaScript={injectedScript}
            onMessage={onMessage}
            applicationNameForUserAgent={USER_AGENT_SUFFIX}
            // about:srcdoc is the PDF card; blob:/data: are the page's own files.
            originWhitelist={["http://*", "https://*", "about:*", "blob:*", "data:*"]}
            onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
            onOpenWindow={onOpenWindow}
            setSupportMultipleWindows
            // Sessions (JWTs in localStorage) persist across app restarts, like a browser.
            domStorageEnabled
            javaScriptEnabled
            cacheEnabled
            // <input type="file"> (evidence uploads) works without file:// access; keep it off.
            allowFileAccess={false}
            // Evidence videos/audio play inline; fullscreen video allowed.
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            allowsBackForwardNavigationGestures
            allowsLinkPreview={false}
            decelerationRate="normal"
            overScrollMode="never"
            webviewDebuggingEnabled={__DEV__}
            onLoadStart={() => {
              setLoading(true);
              setLoadError(null);
            }}
            onLoadProgress={({ nativeEvent }) => setProgress(nativeEvent.progress)}
            onLoadEnd={() => {
              setLoading(false);
              markFirstContent();
            }}
            onNavigationStateChange={(state) => {
              canGoBackRef.current = state.canGoBack;
            }}
            onError={onError}
            onRenderProcessGone={reload}
            onContentProcessDidTerminate={reload}
          />

          {loadError || (offline && !firstContentRef.current) ? (
            <ConnectionErrorView
              serverUrl={serverUrl}
              offline={offline}
              description={loadError?.description}
              onRetry={reload}
              onChangeServer={onChangeServer}
            />
          ) : null}
        </View>
      </KeyboardAvoidingView>

      <FileActionSheet
        transfer={transfer}
        busy={actionBusy}
        hasSavedFolder={hasSavedFolder}
        onOpen={onSheetOpen}
        onSave={onSheetSave}
        onShare={onSheetShare}
        onClose={closeSheet}
      />

      <FilePreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onShare={() => previewFile && shareFile(previewFile).catch(() => {})}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  web: { flex: 1, backgroundColor: colors.paper },
});
