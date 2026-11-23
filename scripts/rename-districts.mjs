#!/usr/bin/env node
// Renames the upstream Bengaluru district code to the Singapore districts: koramangala → tanjongpagar,
// hsr → tiongbahru, the sign field kn → zh, and the Kannada font → Noto Sans SC. Identifiers, ids, paths
// and the font only: sign text, layouts and geometry are left exactly as they are.
// Idempotent: run it again and nothing changes.
//
//   node scripts/rename-districts.mjs              apply the rename
//   node scripts/rename-districts.mjs --verify REF  prove the district layouts and worlds are unchanged:
//                                                  map each file's new names back and diff it against REF
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })

const MOVES = [
  ['src/game/districts/hsr', 'src/game/districts/tiongbahru'],
  ['src/game/districts/koramangala.ts', 'src/game/districts/tanjongpagar.ts'],
]

// Order matters: longer, more specific tokens first.
const RULES = [
  [/\bKoramangalaWorld\b/g, 'TanjongPagarWorld'],
  [/\bKORA_PORTAL\b/g, 'TANJONGPAGAR_PORTAL'],
  [/\bkoramangala\b/g, 'tanjongpagar'],
  [/\bHSRWorld\b/g, 'TiongBahruWorld'],
  [/\bHSRGround\b/g, 'TiongBahruGround'],
  [/\bHSR_(?=[A-Z])/g, 'TIONGBAHRU_'],
  [/\bhsr(?=[A-Z])/g, 'tiongbahru'],
  [/\bhsr\b/g, 'tiongbahru'],
  [/\bwarp-(card-)?kn\b/g, 'warp-$1zh'],
  [/--font-kannada\b/g, '--font-zh'],
  [/\bNoto_Sans_Kannada\b/g, 'Noto_Sans_SC'],
  // the sign / district field and the local that holds its font
  [/\bkn(\??):/g, 'zh$1:'],
  [/\.kn\b/g, '.zh'],
  [/\bconst kn = /g, 'const zh = '],
  [/\$\{kn\}/g, '${zh}'],
  [/(['"])blr\1/g, '$1local$1'],
]

// Files whose geometry must survive the rename byte for byte (new path → path at the upstream ref).
const GEOMETRY = {
  'src/game/layout.ts': 'src/game/layout.ts',
  'src/game/world/World.tsx': 'src/game/world/World.tsx',
  'src/game/districts/tanjongpagar.ts': 'src/game/districts/koramangala.ts',
  'src/game/districts/tiongbahru/layout.ts': 'src/game/districts/hsr/layout.ts',
  'src/game/districts/tiongbahru/index.ts': 'src/game/districts/hsr/index.ts',
  'src/game/districts/tiongbahru/World.tsx': 'src/game/districts/hsr/World.tsx',
}

const INVERSE = [
  [/\bTanjongPagarWorld\b/g, 'KoramangalaWorld'],
  [/\bTANJONGPAGAR_PORTAL\b/g, 'KORA_PORTAL'],
  [/\btanjongpagar\b/g, 'koramangala'],
  [/\bTiongBahruWorld\b/g, 'HSRWorld'],
  [/\bTiongBahruGround\b/g, 'HSRGround'],
  [/\bTIONGBAHRU_(?=[A-Z])/g, 'HSR_'],
  [/\btiongbahru(?=[A-Z])/g, 'hsr'],
  [/\btiongbahru\b/g, 'hsr'],
  [/--font-zh\b/g, '--font-kannada'],
  [/\bzh(\??):/g, 'kn$1:'],
  [/\.zh\b/g, '.kn'],
  [/\bconst zh = /g, 'const kn = '],
  [/\$\{zh\}/g, '${kn}'],
]

if (process.argv[2] === '--verify') {
  const ref = process.argv[3]
  if (!ref) throw new Error('usage: --verify REF')
  let bad = 0
  for (const [now, then] of Object.entries(GEOMETRY)) {
    const mapped = INVERSE.reduce((s, [re, to]) => s.replace(re, to), readFileSync(now, 'utf8'))
    const same = mapped === git('show', `${ref}:${then}`)
    if (!same) bad++
    console.log(`${same ? 'same' : 'DIFFERS'}  ${now}  vs  ${ref}:${then}`)
  }
  process.exit(bad ? 1 : 0)
}

for (const [from, to] of MOVES) {
  if (existsSync(from) && !existsSync(to)) git('mv', from, to)
  else if (existsSync(from) && existsSync(to)) throw new Error(`both ${from} and ${to} exist`)
}

const files = git('ls-files', '-z', 'src', 'shared', 'realtime/src', 'realtime/loadtest')
  .split('\0')
  .filter((f) => /\.(ts|tsx|mjs|css)$/.test(f) && existsSync(f))

let changed = 0
for (const f of files) {
  const before = readFileSync(f, 'utf8')
  const after = RULES.reduce((s, [re, to]) => s.replace(re, to), before)
  if (after !== before) {
    writeFileSync(f, after)
    changed++
    console.log(`rewrote ${f}`)
  }
}
console.log(`${changed} file(s) changed`)
