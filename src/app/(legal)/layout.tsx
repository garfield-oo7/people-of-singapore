import Link from 'next/link'
import { CONTACT_EMAIL, SITE_NAME } from '@/lib/site'
import './legal.css'

// The privacy and terms pages: plain reading pages, outside the game.
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-top">
        <Link href="/" className="legal-home">
          ← {SITE_NAME.toUpperCase()}
        </Link>
      </header>
      <main className="legal-body">{children}</main>
      <footer className="legal-foot">
        <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> ·{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </footer>
    </div>
  )
}
