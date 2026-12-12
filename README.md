# People of Singapore

People of Singapore ([peopleofsingapore.com](https://peopleofsingapore.com)) is a stylised 3D Singapore that you walk through in the browser. The characters are the city's designers and builders. Walk up to someone to see what they are building and what they are looking for, then connect.

Built on People of City ([github.com/peopleofcity/peopleofcity](https://github.com/peopleofcity/peopleofcity)) by its contributors, AGPL-3.0.

## Run it

You need Node.js 22 or newer.

```bash
npm ci
npm ci --prefix realtime
npm run dev
```

Open **http://localhost:3000** and press **Enter**. Without Supabase, you can explore all eight districts and meet sample residents downtown. Press **T** for travel, **M** for the map or **F** to find someone. On a phone, drag on the left to walk and on the right to look around. Tap **Travel** to change districts immediately or choose a district on the map to walk to the portal first.

Raffles Place is the default. To start elsewhere, use `?district=tanjongpagar`, `?district=marinabay`, `?district=eastcoastpark`, `?district=sentosa`, `?district=kampongglam`, `?district=joochiat` or `?district=tiongbahru`. The clock runs on Singapore time. Add `&time=20:30` to a district link for a night walk.

For a short walk, [start at Palawan Beach](http://localhost:3000/?district=sentosa&time=15:00) and follow the bridge to the two lookout towers. The map also marks the southern tip of the islet. The tower interiors are closed.

Walk from [Bussorah Street to Haji Lane](http://localhost:3000/?district=kampongglam), follow the terraces on [Koon Seng Road](http://localhost:3000/?district=joochiat) or find the courtyard in [Tiong Bahru Market](http://localhost:3000/?district=tiongbahru). **M** opens each neighbourhood’s map.

### Players and chat

* Without Supabase credentials, press **V** or use **Pause → Create Player**. Your look, colours, display name and optional “What I believe” statement stay in this browser. Anyone using the same browser profile can see them.
* On localhost, open two tabs at the same origin and enter the same district. Press **Y** or tap **Nearby** in both. Guest chat uses the browser’s local channels. Each tab has its own identity. Edit one name after both tabs load to tell them apart.
* Nearby text reaches other participants within 14 metres in the same district room and on the same level. **Listen** plays nearby voices. **Start mic** requests permission to share your voice. **Mute** on a person hides their messages and silences their audio during this session. **Leave** ends chat. Minimise leaves audio active with a visible stop control. Backgrounding stops audio, and travel leaves the conversation.
* With accounts enabled, approved players in a live room can join Nearby. Members can change colours and save a private statement via **Profile → Edit**. Matched members can open their private messages through **Connections** with **C**. Nearby has no stored history.

For accounts, set up Supabase as [Getting started](#getting-started) describes. Use `supabase/schema.sql` for a new project. For upgrades, apply both 20261212 migrations, deploy the updated realtime worker, then release the web app with `NEXT_PUBLIC_REALTIME_URL` set. Use HTTPS for microphone access off localhost. See the [local verification and hosting notes](docs/perf/2026-12-12-neighbourhoods.md).

## Checks

Run these before every change:

```bash
npm test
npx tsc --noEmit -p .
npm --prefix realtime run typecheck
npm run build
scripts/check-city.sh
```

`scripts/check-city.sh` fails when Bengaluru identity from upstream is left in `src`, `shared`, `realtime` or `supabase`. The lines that stay on purpose are listed in `scripts/check-city.allow`.

### Measure play on localhost

The [eight-district check](docs/perf/2026-12-12-neighbourhoods.md) covers the new areas and social features. The [Sentosa check](docs/perf/2026-12-12-sentosa.md) records the earlier avatar and bridge measurements.

Run `npm run build && npm start`. In another terminal, point `CHROME_PATH` at a hardware-accelerated Chromium executable if the Playwright browser is unavailable.

```bash
node scripts/perf/play.mjs 'http://127.0.0.1:3000/?district=raffles&time=15:00' 5k
node scripts/perf/play.mjs 'http://127.0.0.1:3000/?district=raffles&time=15:00' phone
WALK_SECONDS=42 node scripts/perf/play.mjs 'http://127.0.0.1:3000/?district=raffles&time=15:00' 5k
```

Each run records time to Enter, movement, canvas sizes and frames drawn over a walk of 12 seconds by default. `fullFps` covers the walk and `fps` covers the final five seconds. The phone profile uses touch input, 4× CPU throttling, 1.6 Mbps downloads and 150 ms latency. Use `slow-phone` for 400 kbps downloads and 400 ms latency. Both profiles use the host GPU. `retina` models a 5K display at 2× scale. `5k` uses 5120 × 2880 CSS pixels. Adaptive quality scales the 3D world independently of the HUD. Use `?q=high` for full-size desktop captures.

To screenshot the city at noon and at night and print its renderer stats, start the site, then run:

```bash
node scripts/shot.mjs http://localhost:3000 shots/
```

It saves `title-1200.png`, `city-1200.png`, `title-2030.png` and `city-2030.png`, and prints one JSON line for each time (draw calls, triangles, geometries, textures).

## Districts

| District | Chinese | Status |
|---|---|---|
| Tanjong Pagar | 丹戎巴葛 | Built |
| Marina Bay | 滨海湾 | Built |
| East Coast Park | 东海岸公园 | Built, Area C |
| Sentosa | 圣淘沙 | Built, Palawan Beach and the islet |
| Joo Chiat | 如切 | Built, Koon Seng Road and park |
| Tiong Bahru | 中峇鲁 | Built, market and Seng Poh estate |
| one-north | 纬壹 | Coming soon |
| Kampong Gelam | 甘榜格南 | Built, Sultan Mosque forecourt and Haji Lane |
| Raffles Place | 莱佛士坊 | Built |

The district list lives in `src/game/districts/registry.ts`. The three downtown areas use OpenStreetMap snapshots processed by `scripts/osm/build.ts`. The remaining districts use separate layouts under `src/game/sg`. Map data © OpenStreetMap contributors, ODbL.

---

*The rest of this file is the People of City README from upstream. It describes the foundation that this site is built on.*

<div align="center">

<img src="docs/banner.webp" alt="People of City: a crew of residents standing on a city street at sunset, beside the portal" width="100%">

### One world. Many cities. Built by everyone.

An open foundation for building interactive virtual cities where people can discover, connect and explore.

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![checks](https://github.com/peopleofcity/peopleofcity/actions/workflows/checks.yml/badge.svg)](https://github.com/peopleofcity/peopleofcity/actions/workflows/checks.yml)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Built with Three.js](https://img.shields.io/badge/built%20with-three.js-black.svg)](https://threejs.org)

**Live:** [People of Bengaluru](https://peopleofbengaluru.com) · [People of SF](https://peopleofsf.com)

![Walking down a street in Koramangala, Bengaluru: residents' name plates float over their heads](docs/screenshot.jpg)

</div>

People of City is a stylised 3D city you walk through in the browser, where every character is a real person. Walk up to someone, see what they're building and what they're looking for, and connect. It runs on any laptop or phone, no download.

This repository is the foundation: the city engine, the people, and the social layer, ready for you to make it **your** city.

<table>
<tr>
<td><img src="docs/screenshot-title.jpg" alt="The title screen: a slow cinematic orbit over the neighbourhood at dusk"></td>
<td><img src="docs/screenshot-night.jpg" alt="The same street at 8:30 PM: street lights on, windows lit, residents walking"></td>
</tr>
<tr>
<td align="center"><sub>The title screen, orbiting the neighbourhood</sub></td>
<td align="center"><sub>Night falls on the city's real clock</sub></td>
</tr>
</table>

<sub>All screenshots are from this repository running locally with no configuration.</sub>

---

## The vision

It started with **People of Bengaluru**: an experiment to bring a city's people into an interactive virtual world. Instead of scrolling a list of profiles, you walk down a street in Koramangala and meet the designers and builders who live there.

As more creators started exploring the idea for their own cities, the project grew into a shared foundation that anyone can use to create their own virtual city.

We want to see what people around the world build with it.

## What can you build?

Any city. A few we'd love to walk through:

| | |
|---|---|
| 🌊 **People of Chennai** | Marina Beach, Mylapore's temple streets, filter coffee at every corner |
| 🕌 **People of Hyderabad** | Charminar, Hitech City's glass, biryani queues |
| 🚕 **People of Mumbai** | Bandra's lanes, local trains, sea-facing promenades |
| 🗼 **People of Tokyo** | Shibuya crossings, konbini lights, quiet backstreets |
| 🌉 **People of San Francisco** | Mission Bay, cable cars, fog over the hills ([one already exists](https://peopleofsf.com)) |

Your town, your campus, your neighbourhood: creators are welcome to experiment with any city.

---

## Features

### Available now

Everything here exists in this codebase today.

**The city** (runs with no backend at all)
- **A stylised 3D neighbourhood you can walk through.** Tanjong Pagar, built in code from OpenStreetMap footprints and a kit of bevelled pieces: shophouse rows with five-foot ways, a kopitiam, HDB slabs and a void deck, bus stops, trees and street furniture (`src/game/sg/`).
- **A second district through a portal:** Raffles Place (`src/game/sg/raffles/`): the park between MRT exits A and B, the towers around it and Boat Quay on the Singapore River, with a travel transition between them.
- **Day and night on the city's real clock.** The sky, sun, street lights and night windows follow the local time (`src/game/scene/`).
- **Cinematic look:** post-processing with ambient occlusion, bloom, filmic tone mapping and a vignette, scaled down on phones.
- **Sound:** generative music and ambience, synthesised live in the browser, plus UI sounds (`src/game/audio/`).
- **Desktop and phone:** keyboard and mouse, or touch with a thumb joystick (`src/game/hud/TouchControls.tsx`).
- **Residents as characters:** each person is a 3D character with a name plate showing their role and what they're looking for. Without a database, sample residents walk the streets.
- **Find someone:** search by name or role, and a guide line leads you to them (`F`).

**The social layer** (needs a Supabase backend, see [Getting started](#getting-started))
- **Sign in** with a six-digit email code (Supabase Auth).
- **Getting in:** invite codes, or an application reviewed by an admin. Applications are free in this foundation.
- **Profiles:** role, company, what you're building, links, open to work, and your character's look, created in an in-game character creator.
- **Status:** a short line and an emoji above your head ("up for coffee ☕").
- **Connect and chat:** send a request with a reason, and chat once matched. Messages arrive live.
- **Invites:** every resident holds a few invite codes to share.
- **Day Zero missions:** four first things a new resident does in the city.
- **Admin:** a review queue for applications, invites and reports (`/admin`).
- **Live city:** see who's online and where they're walking, in real time, through a small Cloudflare Workers server (`realtime/`).

### Not included

People of Bengaluru's email templates and sending, and its payments, are not part of this repository. Small **fillers** stand in for email (`src/lib/server/email/send.ts`) and payments (`src/lib/server/dodo.ts`). They send nothing, so you can plug in your own.

See the [Roadmap](#roadmap) for what's planned.

---

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) **22** and npm
- [Git](https://git-scm.com)
- *For accounts and the social layer:* a free [Supabase](https://supabase.com) project
- *For the live city (optional):* a free [Cloudflare](https://cloudflare.com) account

### 1. Clone and install

```bash
git clone https://github.com/peopleofcity/peopleofcity.git
cd peopleofcity
npm install
```

### 2. Run the city

```bash
npm run dev
```

Open **http://localhost:3000** and press **ENTER**. With no configuration, the city runs as a guest walk-through with sample residents.

**Controls:** `WASD` / arrows to move · `Shift` to run · mouse to look · `E` to talk to someone · `F` to find someone · `C` for connections · `M` for the map · `Shift+M` to mute · `Esc` to pause. On a phone: left thumb moves, right thumb looks, tap someone to talk.

**Handy URL flags:** `?time=19:30` freezes the clock (try the night) · `?debug` shows renderer stats.

### 3. Configure your environment

```bash
cp .env.example .env.local
```

| Variable | What it's for | Required |
|---|---|---|
| `SUPABASE_URL` | Your Supabase project URL | For accounts |
| `SUPABASE_PUBLISHABLE_KEY` | Public key, safe in the browser (row-level security guards the data) | For accounts |
| `SUPABASE_SECRET_KEY` | Server-only key for API routes. **Never commit it or expose it to the browser** | For accounts |
| `CRON_SECRET` | Protects the unread-message reminder route `/api/cron/chat-digest` | Optional |
| `NEXT_PUBLIC_REALTIME_URL` | Address of the live-city server (`http://localhost:8787` locally) | Optional |

`.env.local` is git-ignored. Never commit real keys.

### 4. Set up the database

The social layer runs on **Supabase**: Postgres with row-level security, Auth (email codes), and Realtime (private per-user channels).

This repository ships a **starter database**: every table, privacy rule and database function the app uses, with no data.

1. Create a free project at [supabase.com](https://supabase.com), and copy its URL and keys into `.env.local` (Project Settings → API).
2. Open **SQL Editor**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql), and run it once. *(Using the Supabase CLI? The same steps are in order in `supabase/migrations/`, so `supabase db push` works too.)*
3. **Turn on sign-in codes:** under **Authentication → Emails**, make the *Magic Link* template show the code, e.g. `Your code is {{ .Token }}`. The game asks for the six-digit code, not a link.
4. **Make yourself the first admin.** Sign-in never creates accounts (people join through an invite or an application), so create yours by hand: **Authentication → Users → Add user**, with your email and *Auto Confirm User* ticked. Then run in the SQL Editor:
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';
   ```
5. **Open the admin** at **http://admin.localhost:3000** (or `/admin`), sign in with your email code, and issue your first invite codes. Use one yourself in the game (`?invite=CODE`) to become the city's first resident.

Restart `npm run dev`, and sign-in, invites, applications, profiles, connect and chat all work. The schema was tested end to end (invites, joining, connecting, chatting, and strangers being kept out of other people's chats and applications).

### 5. The live city (optional)

The live city is a small Cloudflare Workers + Durable Objects server in `realtime/`.

```bash
npm --prefix realtime install
# put your Supabase URL and publishable key in realtime/wrangler.toml (the YOUR_… placeholders)
npm run rt:dev          # serves it at http://localhost:8787
```

Then set `NEXT_PUBLIC_REALTIME_URL=http://localhost:8787` in `.env.local` and restart `npm run dev`. To deploy it, see `realtime/wrangler.toml` and run `npm --prefix realtime run deploy:production` with your own Cloudflare account.

### 6. Test and build for production

```bash
npm test                 # unit tests (vitest)
npx tsc --noEmit -p .    # type-check
npm run build            # production build
npm start                # serve the production build at http://localhost:3000
```

The app is a standard Next.js app and deploys to [Vercel](https://vercel.com) or any Node host. Add the same environment variables in your host's settings.

---

## Build your own city

This is what the foundation is for. The short version:

1. **Name it.** Change the site's name, title, description and address in `src/lib/site.ts`, and the city name in the HUD (`src/game/hud/HUD.tsx`) and the web app manifest (`src/app/manifest.ts`).
2. **Set the clock.** The day/night cycle follows the city's time. Change the offset in `cityHour()` in `src/game/scene/daylight.ts`.
3. **Draw your districts.** Each district lives in `src/game/districts/`, and the list of districts with their names and colours is in `src/game/districts/registry.ts`.
4. **Build your streets.** Buildings are assembled from the kit in `src/game/world/kit.tsx` (walls, windows, balconies, signs, awnings and more) and placed in `src/game/layout.ts`.
5. **Paint it.** The whole city's colours are one palette in `src/lib/palette.ts`.
6. **Dress your people.** Character styles are in `src/game/characters/roster.ts`, and the models are GLB files in `public/models/characters/`.
7. **Bring your people in.** Replace the sample residents in `src/game/people/profiles.ts`, or connect Supabase for real profiles.

Much of the city identity is **hardcoded today**, not configurable: Bengaluru appears in about 35 places in `src/`, from Kannada street names to the clock. [CUSTOMIZATION.md](CUSTOMIZATION.md) walks through every customisation point with real file paths, and proposes a single city config file as a future improvement.

---

## Become a city creator

1. **Fork** this repository.
2. **Build** your city: districts, landmarks, look and sound.
3. **Customise** the experience for your community.
4. **Deploy** it to your own domain.
5. **Share** it with the People of City team: see [SUBMISSIONS.md](SUBMISSIONS.md).

Exceptional projects may be considered for collaboration and potential inclusion in the official People of City ecosystem. Submitting doesn't guarantee inclusion.

## Who maintains it

This repository is maintained by **People of Singapore** ([hello@peopleofsingapore.com](mailto:hello@peopleofsingapore.com)).

It is a fork of People of City, built by **Shai Krish** and **Aaqif Shafi**, who also built People of Bengaluru. Improvements to the underlying foundation (graphics, gameplay, environments and shared functionality) are published in the [official repository](https://github.com/peopleofcity/peopleofcity).

## Roadmap

**Available now**
- A walkable, stylised 3D city with two districts and portal travel
- Day and night on the real clock, generative music and ambience
- Characters, name plates, sample residents, and find-someone search
- Desktop and touch controls
- With Supabase (starter database included): email-code sign-in, invites, applications and admin review, profiles, status, connect and chat, Day Zero missions
- With the realtime server: the live city (who's online, live positions)

**Currently exploring**
- A single city config file, so a new city starts from one file instead of many
- Clearer extension points for districts and landmarks

**Future possibilities**
- A shared map of People of City cities
- Travelling between cities
- Community-made building kits and character packs

## Community and collaboration

Developers, designers, 3D artists and builders are all welcome.

- **Something wrong on peopleofsingapore.com:** write to [hello@peopleofsingapore.com](mailto:hello@peopleofsingapore.com)
- **Report a bug:** [open an issue](https://github.com/peopleofcity/peopleofcity/issues/new/choose)
- **Suggest a feature:** [open an idea](https://github.com/peopleofcity/peopleofcity/issues/new/choose)
- **Ask a question:** [Discussions](https://github.com/peopleofcity/peopleofcity/discussions)
- **Submit an improvement:** read [CONTRIBUTING.md](CONTRIBUTING.md), then open a pull request
- **Showcase your city:** post it in [Discussions](https://github.com/peopleofcity/peopleofcity/discussions) and see [SUBMISSIONS.md](SUBMISSIONS.md)
- **Report a security issue:** privately, see [SECURITY.md](SECURITY.md)

Please be kind: [Code of Conduct](CODE_OF_CONDUCT.md).

## Documentation

| | |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How the project is put together |
| [CUSTOMIZATION.md](CUSTOMIZATION.md) | Make it your city, step by step |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute to the foundation |
| [SUBMISSIONS.md](SUBMISSIONS.md) | Showcase your city |
| [CHANGELOG.md](CHANGELOG.md) | What changed, release by release |
| [design.md](design.md) · [sounddesign.md](sounddesign.md) | The art and sound direction |

## License

[GNU AGPL-3.0](LICENSE). Use it, change it and run it. If you run a modified version for others, including as a website, publish your source under the same license.

Copyright © 2026 People of City.
