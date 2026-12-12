import { afterEach, describe, expect, it, vi } from 'vitest'
import nextConfig from './next.config'
import { unstable_getResponseFromNextConfig } from 'next/experimental/testing/server'

// No page of the site, the review queue included, may be framed by another site (security audit 2026-11-24, the
// frame-ancestors lead): every response says so, on production and on every other deployment.

const headersOn = async (vercelEnv: string | undefined) => {
  vi.stubEnv('VERCEL_ENV', vercelEnv)
  const rules = (await nextConfig.headers?.()) ?? []
  return rules.find((r) => r.source === '/:path*')?.headers ?? []
}

describe('response headers', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ['sc-0123456789ab.woff2', true], ['kr-0123456789ab.woff2', true], ['tamil-0123456789ab.woff2', true],
    ['OFL.txt', false], ['sc-current.woff2', false],
  ] as const)('limits immutable caching to content-addressed sign fonts (%s)', async (filename, immutable) => {
    const response = await unstable_getResponseFromNextConfig({ url: 'https://example.test/fonts/signs/' + filename, nextConfig })
    expect(response.headers.get('cache-control')?.includes('immutable') ?? false).toBe(immutable)
  })

  for (const env of ['production', 'preview', undefined]) {
    it(`forbid framing on every path (VERCEL_ENV=${env})`, async () => {
      const h = await headersOn(env)
      expect(h).toContainEqual({ key: 'X-Frame-Options', value: 'DENY' })
      expect(h).toContainEqual({ key: 'Content-Security-Policy', value: "frame-ancestors 'none'" })
    })
  }
})
