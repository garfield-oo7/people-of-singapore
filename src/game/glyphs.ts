// Every non-Latin character a sign, board, mural or the portal paints onto a canvas, by the font that draws it.
// The script fonts (src/app/layout.tsx) arrive in unicode-range slices, so useFontsReady (textures.ts) loads the
// slices for exactly these before any canvas paints. glyphs.test.ts fails when a sign uses a character missing here.
export const SIGN_GLYPHS = {
  /** Noto Sans SC: Chinese and the arrows */
  zh: '鱼尾狮滨湾←→↓七中丹二五佛光克入公凉凳出力包区南卡发口叶号司合吐告咖啡园地坊士壹室峇巴市布店座戎成所拉料旅星杂条来栏格梯椰榜永海炒煲瓦甘电社福站第粿纬缝茶莱莲葛行裁诊货路金铁面饭饮鲁鸡刹与熟食心厨大小焼美肉诚阪摩斯漢堡东岸',
  /** Noto Sans KR */
  ko: '강구불소숯스우이주하한',
  /** Noto Sans Tamil */
  ta: 'கடனபமரஸீுூை்',
} as const
