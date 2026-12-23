import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor wraps the built web app (dist/) into the Android WebView.
// The WebView uses the https://localhost origin by default, so IndexedDB saves,
// web workers (MapLibre, Cesium) and fetch behave like on a normal web page.
const config: CapacitorConfig = {
  appId: 'com.itztotalynotsam.cellnetsandbox',
  appName: 'CellNet Sandbox',
  webDir: 'dist',
  backgroundColor: '#070d1a',
  android: {
    backgroundColor: '#070d1a',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
