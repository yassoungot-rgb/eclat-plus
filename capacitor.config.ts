import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.eclatplus.livreur',
  appName: 'ECLAT PLUS Livreur',
  webDir: 'dist',
  server: {
    // En prod APK : pointez VITE_API_URL vers l’API HTTPS publique au build.
    // androidScheme permet les appels fetch vers l’API distante.
    androidScheme: 'https',
  },
}

export default config
