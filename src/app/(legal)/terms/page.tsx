import type { Metadata } from 'next'
import Link from 'next/link'
import { CONTACT_EMAIL, SITE_NAME, SOURCE_URL, UPSTREAM_URL } from '@/lib/site'

export const metadata: Metadata = { title: 'Terms', alternates: { canonical: '/terms' } }

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>

export default function Terms() {
  return (
    <>
      <h1>Terms</h1>
      <p className="legal-updated">Last updated 25 November 2026</p>

      <p>
        These terms cover your use of {SITE_NAME}. By walking the city or joining it, you agree to them. If something here is
        unclear, write to {mail}.
      </p>

      <h2>What it is</h2>
      <p>
        {SITE_NAME} is a free, stylised 3D Singapore where the characters are real designers and builders. Anyone can walk it
        as a guest. Becoming visible takes an invite from a member or an application that a reviewer approves. Reviewers decide
        who joins, and may say no.
      </p>

      <h2>Being a member</h2>
      <ul>
        <li>Use your own name and describe your own work truthfully. Don’t pretend to be someone else.</li>
        <li>Be decent. No harassment, hate, threats, sexual content aimed at people, spam or selling in people’s chats.</li>
        <li>Don’t scrape the city, automate accounts or try to get around the rules the server enforces.</li>
        <li>Only share invite codes with people you’d vouch for.</li>
      </ul>
      <p>
        You can block or report anyone. We may hide a profile, remove a member or revoke invites when someone breaks these terms,
        and we don’t have to give notice first.
      </p>

      <h2>Your content</h2>
      <p>
        What you put in your profile, status and messages stays yours. You let us store it and show it in the city as the{' '}
        <Link href="/privacy">privacy page</Link> describes, for as long as you keep it there.
      </p>

      <h2>No guarantees</h2>
      <p>
        We run {SITE_NAME} as it is, and it may change, break or go offline. To the extent the law allows, we aren’t liable for
        losses that come from using it, or from what other members say or do.
      </p>

      <h2>Open source</h2>
      <p>
        {SITE_NAME} is built on <a href={UPSTREAM_URL}>People of City</a> by its contributors, and is licensed under the GNU
        Affero General Public License v3.0.
        {SOURCE_URL && (
          <>
            {' '}
            The source code for this site is at <a href={SOURCE_URL}>{SOURCE_URL.replace('https://', '')}</a>.
          </>
        )}{' '}
        The character models are CC0, by Quaternius and by Tomás Laulhé and Don McCurdy; the footstep and impact sounds
        are CC0, by Kenney.
      </p>

      <h2>The law</h2>
      <p>These terms are governed by the laws of Singapore.</p>

      <h2>Changes</h2>
      <p>If we change these terms, we’ll update this page and the date at the top.</p>
    </>
  )
}
