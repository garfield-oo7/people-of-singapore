import type { RoomDistrict } from '../../../shared/net/config'
import type { Status } from '../status'
import { isLook, type Look } from '../characters/look'

export type { Look } from '../characters/look'

export function profileRowLook(row: { character: string; look?: unknown } | null): Look | undefined {
  return row && 'look' in row && isLook(row.look) ? row.look : undefined
}
// SAMPLE PROFILES — fictional people and companies, for prototyping only.
// Replace with real, consented designer profiles before sharing publicly.

export type Profile = {
  id: string
  name: string
  role: string
  company: string
  /** Where in Singapore they say they're from (not where they stand in the scene). */
  location: string
  visiting?: RoomDistrict
  building?: string
  previously?: string
  openToWork: boolean
  skills: string[]
  links: { portfolio?: string; linkedin?: string; x?: string }
  /** Character style from the roster. */
  character: string
  look?: Look
  /** Where they start in their district (a slot of one of its spots). */
  spot: { x: number; z: number; face: number }
  /** Fictional sample person (not a real profile). */
  sample?: boolean
  /** Their status above the nameplate (Phase 5F): a short line + emoji. */
  status?: Status
}

/** A sample person names the spot they hang out at; the directory gives them a slot there, as it does real members. */
export type SampleProfile = Omit<Profile, 'spot'> & { hangout: string }

export const PEOPLE: SampleProfile[] = [
  {
    id: 'weiling',
    status: { emoji: '☕', text: 'Up for a kopi chat about design systems', expiresAt: null },
    name: 'TAN WEI LING',
    role: 'Product Designer',
    company: 'Kettle',
    location: 'Tanjong Pagar',
    building: 'Doodle Desk',
    previously: 'Hopscotch',
    skills: ['Figma', 'Prototyping', 'Fintech'],
    openToWork: false,
    links: {},
    character: 'designer',
    hangout: 'tp-kopitiam',
  },
  {
    id: 'nurul',
    status: { emoji: '👀', text: 'Looking for a frontend co-founder', expiresAt: null },
    name: 'NURUL AISYAH',
    role: 'Founder',
    company: 'Kueh Studio',
    location: 'Kampong Glam',
    building: 'Kueh — a design system for multilingual apps',
    skills: ['Design systems', 'Multilingual type', 'Hiring'],
    openToWork: false,
    links: {},
    character: 'founder',
    visiting: 'marinabay',
    hangout: 'mb-rail',
  },
  {
    id: 'marcus',
    name: 'MARCUS LIM',
    role: 'Partner',
    company: 'Banyan Ventures',
    location: 'Raffles Place',
    skills: ['Seed investing', 'Consumer', 'SaaS'],
    openToWork: false,
    links: {},
    character: 'investor',
    hangout: 'raffles-station',
  },
  {
    id: 'arvind',
    name: 'ARVIND PILLAI',
    role: 'Design Engineer',
    company: 'Loop Labs',
    location: 'Raffles Place',
    building: 'Tokenizer — Figma tokens to code',
    skills: ['React', 'Design tokens', 'Figma plugins'],
    openToWork: true,
    links: {},
    character: 'developer',
    hangout: 'raffles-lawn',
  },
  {
    id: 'darren',
    status: { emoji: '🎧', text: 'Heads down till 6 — ping me after', expiresAt: null },
    name: 'DARREN CHUA',
    role: 'Motion Designer',
    company: 'Freelance',
    location: 'Tanjong Pagar',
    building: 'Kinetic type experiments',
    skills: ['Motion', 'After Effects', 'Type'],
    openToWork: true,
    links: {},
    character: 'rockstar',
    hangout: 'tp-fivefoot',
  },
  {
    id: 'kavitha',
    status: { emoji: '💼', text: 'Hiring two product designers this month!', expiresAt: null },
    name: 'KAVITHA RAJ',
    role: 'Brand Designer',
    company: 'Tembusu Labs',
    location: 'Tanjong Pagar',
    building: 'Tembusu Labs rebrand',
    previously: 'Studio Kopi',
    skills: ['Branding', 'Illustration', 'Identity'],
    openToWork: false,
    links: {},
    character: 'creative',
    hangout: 'tp-kopitiam',
  },
  {
    id: 'hafiz',
    status: { emoji: '🧪', text: 'Shipping v2 this week — need beta testers', expiresAt: null },
    name: 'HAFIZ RAHMAN',
    role: 'Indie Hacker',
    company: 'Solo',
    location: 'Raffles Place',
    building: 'BusBuddy — live bus arrival times',
    skills: ['Mobile', 'Maps', 'Shipping fast'],
    openToWork: false,
    links: {},
    character: 'maker',
    hangout: 'raffles-canteen',
  },
  {
    id: 'joel',
    name: 'JOEL PEREIRA',
    role: 'Head of Product',
    company: 'Juno Pay',
    location: 'one-north',
    previously: 'Two startups, one exit',
    skills: ['Product strategy', 'Payments', 'Growth'],
    openToWork: false,
    links: {},
    character: 'pm',
    hangout: 'tp-voiddeck',
  },
  {
    id: 'shuhui',
    name: 'GOH SHU HUI',
    role: 'Design Systems Lead',
    company: 'Sutra',
    location: 'Raffles Place',
    building: 'Open-source icon set',
    skills: ['Design systems', 'Icons', 'Accessibility'],
    openToWork: true,
    links: {},
    character: 'hero',
    hangout: 'raffles-walk',
  },
  {
    id: 'amira',
    status: { emoji: '', text: 'New in Singapore, say hi!', expiresAt: null },
    name: 'AMIRA HASSAN',
    role: 'Interaction Designer',
    company: 'Orbit Forge',
    location: 'Tanjong Pagar',
    building: 'Mission-control UI',
    skills: ['Interaction', 'Data viz', 'Spacetech'],
    openToWork: false,
    links: {},
    character: 'moonshot',
    hangout: 'tp-plaza',
  },
  {
    id: 'ryan',
    name: 'RYAN TEO',
    role: 'Creative Technologist',
    company: 'Byte Pasar',
    location: 'Katong',
    building: 'Robots that sketch',
    skills: ['Creative coding', 'Robotics', '3D'],
    openToWork: true,
    links: {},
    character: 'bot',
    visiting: 'marinabay',
    hangout: 'mb-kiosk',
  },
]
