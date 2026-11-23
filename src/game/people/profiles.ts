import type { Status } from '../status'
// SAMPLE PROFILES — fictional people and companies, for prototyping only.
// Replace with real, consented designer profiles before sharing publicly.

export type Profile = {
  id: string
  name: string
  role: string
  company: string
  /** Where in Singapore they say they're from (not where they stand in the scene). */
  location: string
  building?: string
  previously?: string
  openToWork: boolean
  skills: string[]
  links: { portfolio?: string; linkedin?: string; x?: string }
  /** Character style from the roster. */
  character: string
  /** Where they spend time in the district. Either a fixed spot or a looping walk. */
  spot?: { x: number; z: number; face: number }
  path?: [number, number][]
  pause?: number
  /** Fictional sample person (not a real profile). */
  sample?: boolean
  /** Their status above the nameplate (Phase 5F): a short line + emoji. */
  status?: Status
}

const PI = Math.PI

export const PEOPLE: Profile[] = [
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
    spot: { x: 11, z: -5.85, face: PI },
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
    spot: { x: 14.0, z: -5.95, face: PI - 0.5 },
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
    spot: { x: 15.15, z: -6.95, face: -0.97 },
  },
  {
    id: 'arvind',
    name: 'ARVIND PILLAI',
    role: 'Design Engineer',
    company: 'Loop Labs',
    location: 'Tiong Bahru',
    building: 'Tokenizer — Figma tokens to code',
    skills: ['React', 'Design tokens', 'Figma plugins'],
    openToWork: true,
    links: {},
    character: 'developer',
    spot: { x: -19, z: 9.8, face: PI },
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
    path: [
      [13, 13],
      [27, 13],
      [27, 27],
      [13, 27],
    ],
    pause: 0.8,
  },
  {
    id: 'kavitha',
    status: { emoji: '💼', text: 'Hiring two product designers this month!', expiresAt: null },
    name: 'KAVITHA RAJ',
    role: 'Brand Designer',
    company: 'Peepal Labs',
    location: 'Tanjong Pagar',
    building: 'Peepal Labs rebrand',
    previously: 'Studio Kopi',
    skills: ['Branding', 'Illustration', 'Identity'],
    openToWork: false,
    links: {},
    character: 'creative',
    spot: { x: -16.2, z: 7.15, face: PI },
  },
  {
    id: 'hafiz',
    status: { emoji: '🧪', text: 'Shipping v2 this week — need beta testers', expiresAt: null },
    name: 'HAFIZ RAHMAN',
    role: 'Indie Hacker',
    company: 'Solo',
    location: 'Tiong Bahru',
    building: 'BusBuddy — live bus arrival times',
    skills: ['Mobile', 'Maps', 'Shipping fast'],
    openToWork: false,
    links: {},
    character: 'maker',
    spot: { x: -36, z: 9.4, face: 0 },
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
    path: [
      [-6.4, -11],
      [-6.4, -30],
    ],
    pause: 3,
  },
  {
    id: 'shuhui',
    name: 'GOH SHU HUI',
    role: 'Design Systems Lead',
    company: 'Sutra',
    location: 'Tiong Bahru',
    building: 'Open-source icon set',
    skills: ['Design systems', 'Icons', 'Accessibility'],
    openToWork: true,
    links: {},
    character: 'hero',
    spot: { x: 20, z: 10.6, face: 0 },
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
    spot: { x: 6.6, z: 16.6, face: 0 },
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
    spot: { x: 17.5, z: 23, face: -0.6 },
  },
]
