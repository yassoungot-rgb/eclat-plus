import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'bcryptjs'],
  // Existing React app lives under src/ and uses client routing.
  transpilePackages: [],
}

export default nextConfig
