import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  transpilePackages: ['@react-three/postprocessing'],
  turbopack: {
    resolveAlias: {
      // Production uses Turbopack. This alias keeps N8AO in the lazy desktop chunk.
      // The package's bundled entry imports N8AO eagerly.
      '@react-three/postprocessing': './node_modules/@react-three/postprocessing/src/index.ts',
    },
  },
  // Only these two are sent to the browser. The publishable key is safe to ship (row-level
  // security guards the data). SUPABASE_SECRET_KEY is deliberately NOT listed — it must
  // never reach client code.
  env: {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
  },
  // No site may frame any page, the review queue included (security audit 2026-11-24): frame-ancestors for
  // current browsers, X-Frame-Options for old ones.
  // Search engines only index production (peopleofsingapore.com). Every other deployment — dev, previews,
  // *.vercel.app, local — answers noindex on every response; production keeps the API and /admin out too.
  async headers() {
    const noframe = [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ]
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
    const cache = [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }]
    const assets = ['/models/:path*', '/audio/:path*'].map((source) => ({ source, headers: cache }))
    assets.push({
      source: '/fonts/signs/:family(sc|kr|tamil)-:hash([0-9a-f]{12}).woff2',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
    })
    if (process.env.VERCEL_ENV !== 'production') return [...assets, { source: '/:path*', headers: [...noframe, ...noindex] }]
    return [
      ...assets,
      { source: '/:path*', headers: noframe },
      { source: '/api/:path*', headers: noindex },
      { source: '/admin', headers: noindex },
    ]
  },
}

export default nextConfig
