import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.eclatplus.livreur',
  appName: 'GEST-ECLAT+',
  webDir: 'dist',
  server: {
    // Bundle local (dist/) ; l’API publique est injectée via VITE_API_URL au build.
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
