'use client'

import App from './App'
import { Providers } from './app/providers'

export default function ClientApp() {
  return (
    <Providers>
      <App />
    </Providers>
  )
}
