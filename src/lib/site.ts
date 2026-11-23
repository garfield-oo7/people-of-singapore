// The public face of the site: its address, name and what search engines may do with it.
// Server-side only where it matters (VERCEL_ENV isn't sent to the browser).

/** The one address search engines should know. Every other host (dev, previews, *.vercel.app) is noindex. */
export const SITE_URL = 'https://peopleofsingapore.com'

/** The review queue lives on its own subdomain (src/proxy.ts): production, dev (staging data), and local (admin.localhost). */
export const ADMIN_HOSTS = ['admin.peopleofsingapore.com', 'dev.admin.peopleofsingapore.com', 'admin.localhost']

/** The game this page belongs to (browser only): admin.x → x, dev.admin.x → dev.x (same scheme and port), else this origin. */
export function gameOrigin() {
  const { hostname: h, protocol, port } = window.location
  if (!ADMIN_HOSTS.includes(h)) return window.location.origin
  return `${protocol}//${h.replace(/^(dev\.)?admin\./, '$1')}${port ? `:${port}` : ''}`
}

/** The public sites' hosts, where /admin doesn't exist. */
export const PUBLIC_HOSTS = ['peopleofsingapore.com', 'www.peopleofsingapore.com', 'dev.peopleofsingapore.com']

export const SITE_NAME = 'People of Singapore'

export const SITE_TITLE = 'People of Singapore — walk the city, meet its designers and builders'

export const SITE_DESCRIPTION =
  'A stylised 3D Singapore you can walk through. Every character is a real designer or builder: find them in Raffles Place and Tanjong Pagar, see what they’re building, and say hi.'

// TODO(owner): confirm contact email
/** Where people write to us (privacy requests, reports, anything else). */
export const CONTACT_EMAIL = 'hello@peopleofsingapore.com'

/** The open foundation this site is built on. */
export const UPSTREAM_URL = 'https://github.com/peopleofcity/peopleofcity'

// TODO(owner): set this to this fork's public repository before deploying. The AGPL asks a network
// service to offer its users the modified source, and the upstream repo doesn't hold our changes.
/** Where this site's own source code lives. Empty: the terms page names only the upstream foundation. */
export const SOURCE_URL: string = ''

/** Google Analytics 4 measurement ID, e.g. 'G-XXXXXXXXXX'. Empty: no analytics. Loads only on production (see ANALYTICS_ON). */
export const GA_ID = ''

/**
 * True only on the Vercel production deployment (peopleofsingapore.com). Dev, previews and local
 * are never indexed and never send analytics. Read at build time; Vercel sets VERCEL_ENV itself.
 */
export const IS_PRODUCTION = process.env.VERCEL_ENV === 'production'

export const ANALYTICS_ON = IS_PRODUCTION && !!GA_ID
