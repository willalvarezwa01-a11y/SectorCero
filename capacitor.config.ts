import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.codemaster.sectorcero',
  appName: 'Sector Cero',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    backgroundColor: '#080b14',
    allowMixedContent: false,
  },
};

export default config;
