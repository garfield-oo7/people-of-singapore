import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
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
    if (process.env.VERCEL_ENV !== 'production') return [{ source: '/:path*', headers: [...noframe, ...noindex] }]
    return [
      { source: '/:path*', headers: noframe },
      { source: '/api/:path*', headers: noindex },
      { source: '/admin', headers: noindex },
    ]
  },
}

export default nextConfig
