import type { MetadataRoute } from 'next'
import { IS_PRODUCTION, SITE_URL } from '@/lib/site'

// The city is one page; people live inside it, not at URLs of their own. Plus the privacy and terms pages.
export default function sitemap(): MetadataRoute.Sitemap {
  if (!IS_PRODUCTION) return []
  return [
    { url: SITE_URL, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE_URL}/terms`, changeFrequency: 'yearly', priority: 0.2 },
  ]
}
