import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.sastakahan',
  appName: 'SastaKahan',
  webDir: 'dist',
  // The page's colour before anything is drawn: same green as the start screen (styles.xml, index.html).
  backgroundColor: '#0B3B2B',
  plugins: {
    // Native HTTP: no CORS, requests go out from the phone like a normal browser.
    CapacitorHttp: { enabled: true },
    LocalNotifications: { smallIcon: 'ic_stat_icon', iconColor: '#0B7A47' },
    // The page draws behind the status bar from the first frame, so it doesn't jump down when the insets arrive.
    SystemBars: { initialViewportFitValueHint: 'cover' },
    // Watchlist price checks every ~4 hours, even with the app closed (src/runner/background.ts).
    BackgroundRunner: {
      // The runner's CapacitorKV storage is the Android SharedPreferences file with this name.
      // "CapacitorStorage" is the file @capacitor/preferences uses, so the runner reads and
      // updates the same watchlist, settings and cards as the app.
      label: 'CapacitorStorage',
      src: 'runners/background.js',
      event: 'checkWatchlist',
      repeat: true,
      interval: 240,
      autoStart: true,
    },
  },
};

export default config;
