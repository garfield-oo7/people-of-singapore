import type { Metadata } from 'next'
import { ANALYTICS_ON, CONTACT_EMAIL, SITE_NAME, SITE_URL } from '@/lib/site'

export const metadata: Metadata = { title: 'Privacy', alternates: { canonical: '/privacy' } }

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>

export default function Privacy() {
  return (
    <>
      <h1>Privacy</h1>
      <p className="legal-updated">Last updated 25 November 2026</p>

      <p>
        {SITE_NAME} ({SITE_URL.replace('https://', '')}) is a stylised 3D Singapore you can walk through, where the characters
        are designers and builders. This page says what we collect, who sees it and what you can ask us to do with it. We
        are subject to Singapore’s Personal Data Protection Act 2012 (PDPA) for the personal data we hold. Questions go to {mail}.
      </p>

      <h2>Walking around as a guest</h2>
      <p>
        You can walk the city without an account. We don’t ask who you are. Your browser keeps a few things on your own device
        (local storage), such as a profile you’ve started filling in, so a reload doesn’t lose it. Our hosting provider keeps
        the usual short-lived request logs.
      </p>

      <h2>When you sign in or apply</h2>
      <ul>
        <li>
          <b>Your email address.</b> You sign in with a six-digit code sent to it; there are no passwords. Today that code is
          the only email we send.
        </li>
        <li>
          <b>Your profile:</b> name, role, company, neighbourhood, what you’re building, where you worked before, skills,
          whether you’re open to work, your links, your character and your status. Once a reviewer approves you, your profile
          is public: anyone in the city can see it, guests included. Before that, only you and the reviewers can.
        </li>
        <li>
          <b>What I believe.</b> If you save a personal statement in your member settings, only you can see it in the game.
          A local guest’s statement stays in this browser and can be seen by anyone using it.
        </li>
        <li>
          <b>Your application:</b> your answer to why you want to join and, if you give it, a WhatsApp number. Only reviewers
          see these. They’re never shown in the city.
        </li>
      </ul>

      <h2>Connecting and chatting</h2>
      <p>
        Connect requests, the notes on them and private chat messages are stored so that the two people involved can read them. Nobody
        else sees them, with one exception: if you report someone, the request and the latest messages are copied for the
        reviewers who look at the report. Blocks are stored so the person you blocked can’t reach you.
      </p>
      <p>
        Nearby is a separate, live conversation. Other members who join within 14 metres in the same room can see your name
        and messages. Only players who choose to listen receive voice. Starting your mic shares audio with those listeners
        until you mute, leave or switch away. The room relays Nearby messages and audio without saving a history. Other
        participants may still record what they receive.
      </p>
      <p>
        Read receipts (when your app received a message and when you saw it) and typing indicators are shared with the person
        you’re chatting with, and nobody else.
      </p>

      <h2>The live city</h2>
      <p>
        When you’re a member walking the city, your position is sent to our room server about ten times a second so the people
        near you can see you move. It’s held in memory only, never written to a database, and stops when you leave or stand
        still for ten minutes.
      </p>

      <h2>Analytics</h2>
      <p>
        {ANALYTICS_ON
          ? 'We use Google Analytics to count visits and see which parts of the site are used. It sets cookies in your browser.'
          : 'We don’t run analytics or advertising trackers.'}
      </p>

      <h2>Who processes it for us</h2>
      <ul>
        <li>Supabase: the database and sign-in.</li>
        <li>Resend: delivering the sign-in code email.</li>
        <li>Vercel: hosting the website.</li>
        <li>Cloudflare: the live-city room server.</li>
        {ANALYTICS_ON && <li>Google: analytics.</li>}
      </ul>
      <p>
        These providers may store or process data outside Singapore. We don’t sell personal data and we don’t share it with
        advertisers.
      </p>

      <h2>Your choices</h2>
      <p>
        Under the PDPA you can ask to see the personal data we hold about you, correct it, or withdraw your consent and have
        your account deleted. Write to {mail} from the address you signed in with. When we delete an account we delete the
        profile and the data tied to it, except what we have to keep, such as a report someone made about abuse.
      </p>
      <p>You can change your profile and status yourself at any time from the pause menu.</p>

      <h2>Changes</h2>
      <p>If we change what we collect or how we use it, we’ll update this page and the date at the top.</p>
    </>
  )
}
