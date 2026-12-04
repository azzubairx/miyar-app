import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ly.azzubair.miyar',
  appName: 'مِعيار',
  webDir: 'dist',
  android: {
    backgroundColor: '#f6f1e7',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
