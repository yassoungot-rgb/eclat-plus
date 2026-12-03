import type { Metadata, Viewport } from 'next'
import '@fontsource/fraunces/600.css'
import '@fontsource/fraunces/700.css'
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
import '@fontsource/manrope/800.css'
import '../index.css'

export const metadata: Metadata = {
  title: 'GEST-ECLAT+',
  description: 'GEST-ECLAT+ — gestion boutique cosmétique ECLAT PLUS',
  applicationName: 'GEST-ECLAT+',
  appleWebApp: {
    capable: true,
    title: 'GEST-ECLAT+',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: '/logo-eclat-plus.jpg',
    apple: '/logo-eclat-plus.jpg',
  },
  manifest: '/manifest.webmanifest',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#e34234',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  )
}
