export function fontVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'sans-serif'
}

let fontPromise: Promise<void> | null = null
let fontsReady = false

/** The font stack for a sign's second line: Chinese, then Korean and Tamil; each glyph comes from the first face that has it. */
export function scriptFonts() {
  return '"SG Sign SC", "SG Sign KR", "SG Sign Tamil", sans-serif'
}

// Request only the ranges actually painted on canvas across the eight scenes.
// paintedSigns.test.tsx checks every script line against this set at build time.
// The SC face also provides the ASCII punctuation and letters on bilingual lines.
export const paintedGlyphs = '·滨海湾丹戎巴葛东岸公园圣淘沙如切中峇鲁甘榜格南莱佛士坊大阪焼肉刹与美食心第七座电梯布告栏地铁站路克力鱼尾狮←→↓'
const preloadText = paintedGlyphs + Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('')

// Canvas signs are painted once. A missing local fallback must not release still-loading script faces.
export function preloadSignFonts() {
  return fontPromise ??= Promise.allSettled([
    document.fonts.load(`italic 800 64px ${fontVar('--font-display')}`, 'ABC'),
    document.fonts.load(`600 64px ${fontVar('--font-body')}`, 'ABC'),
    document.fonts.load('700 64px "SG Sign SC"', preloadText),
    document.fonts.load('600 64px "SG Sign SC"', preloadText),
    document.fonts.load('700 64px "SG Sign KR"', preloadText),
    document.fonts.load('700 64px "SG Sign Tamil"', preloadText),
  ]).then(() => { fontsReady = true })
}

export function useFontsReady() {
  if (!fontsReady) throw preloadSignFonts()
}
