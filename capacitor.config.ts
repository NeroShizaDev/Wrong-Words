import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kotlew89.wrongworld',
  appName: 'Неверные слова (Wrong Words)',
  webDir: 'dist',
  bundledWebRuntime: false,
  backgroundColor: '#07060d',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#07060d',
    webContentsDebuggingEnabled: true,
  },
};

export default config;
