import { useCallback, useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ServerSetupScreen from "./src/screens/ServerSetupScreen";
import WebAppScreen from "./src/screens/WebAppScreen";
import { getServerUrl, saveServerUrl } from "./src/services/serverStore";
import { clearDownloadCache } from "./src/services/fileService";
import { DEFAULT_WEB_APP_URL } from "./src/config";

// Keep the splash screen up until the web app has painted something.
SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions?.({ duration: 250, fade: true });

const SPLASH_MAX_MS = 10000;

export default function App() {
  const [ready, setReady] = useState(false);
  const [serverUrl, setServerUrl] = useState(null);
  const [editingServer, setEditingServer] = useState(false);

  const hideSplash = useCallback(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    clearDownloadCache();
    getServerUrl().then((url) => {
      setServerUrl(url);
      setReady(true);
    });
    // Never leave someone staring at the splash if the page is slow.
    const timer = setTimeout(hideSplash, SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, [hideSplash]);

  const showSetup = ready && (!serverUrl || editingServer);

  useEffect(() => {
    if (showSetup) hideSplash();
  }, [showSetup, hideSplash]);

  const handleConnected = useCallback(async (url) => {
    await saveServerUrl(url);
    setServerUrl(url);
    setEditingServer(false);
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {!ready ? null : showSetup ? (
        <ServerSetupScreen
          initialUrl={serverUrl || DEFAULT_WEB_APP_URL}
          canCancel={Boolean(serverUrl)}
          onCancel={() => setEditingServer(false)}
          onConnected={handleConnected}
        />
      ) : (
        <WebAppScreen
          serverUrl={serverUrl}
          onFirstContent={hideSplash}
          onChangeServer={() => setEditingServer(true)}
        />
      )}
    </SafeAreaProvider>
  );
}
