// Local supporting tones for the Singapore kit and Tanjong Pagar, derived from design.md §3 and src/lib/palette.ts.
// New world colours go here or in the shared palette, never inline.

export const SG = {
  ORCHID_TOWER: '#9d9ba7',
  ORCHID_PODIUM: '#1f1e30',
  GUOCO_GLASS: '#546472',
  OASIA_SCREEN: '#C45239',
  HDB_OLIVE: '#A0A681',
  // signs
  SIGN_NAVY: '#1F3E73',
  SIGN_HERBAL_GREEN: '#2F4A3A',

  // shared paint accents: shop signs, shutters, kopitiam stools, five-foot-way tiles
  PERANAKAN_TEAL: '#2F6F84',
  OXBLOOD: '#8A3B2E',

  // street furniture
  AC_COMPRESSOR: '#ECE8E0',
  ROUTE_BOARD: '#ECE8E0',
  BEACON_AMBER: '#F2B230',
  LAMP_POLE: '#9CA3AB',
  LINKWAY_ROOF: '#5E6E7A',
  STALL_COUNTER: '#DCD6CA',

  // technical: not surface colours
  TINT_BASE: '#FFFFFF', // canvas white the vertex / material colour multiplies (wall, mullion, louvre slat); not a surface colour
  EMISSIVE_BASE: '#FFFFFF', // emissive colour multiplied by an emissiveMap; the map sets the glow
  LIT_MASK_OFF: '#000000', // night window mask background: black means no glow (a grey would light every wall)

  // textures: shophouse facade (greys, tinted by the vertex colour)
  FACADE_PLASTER: '#E8E4DC',
  FACADE_CORNICE: '#D8D2C6',
  FACADE_WINDOW: '#2F3B4A',
  FACADE_LOUVRE: '#C8C2B6',
  FACADE_SILL: '#F6F2EA',
  FACADE_ARCADE: '#3A342E',
  FACADE_SHOP_GLOW: '#6C5A48',
  FACADE_SHUTTER: '#9AA0A6',
  FACADE_FASCIA: '#F2EEE6',

  // textures: HDB / tower facade
  TOWER_LEDGE: '#DAD5CC',
  TOWER_WINDOW_WARM: '#FFC27A',
  TOWER_WINDOW_COOL: '#E4EEF0',
  TOWER_WINDOW_FRAME: '#E9E4DA',
  TOWER_GLASS: '#56728C',
  TOWER_GLASS_GLINT: '#A9C1D2',
  LAUNDRY_POLE: '#8A8F96',

  // textures: louvres, tiles, grates
  LOUVRE_GAP: '#B8B8B8',
  LOUVRE_SHADOW: '#8C8C8C',
  TILE_GROUND: '#E9E1CF',
  GRATE_FRAME: '#8E949C',
  GRATE_SLOT: '#2B2D33',

  // city
  TOWER_WALL_PALE: '#E7E1D6',
  SUPERTALL_GLASS: '#AFC3D2',
  ROOF_TINT: '#D9B8A6',
  OUTER_GROUND: '#B4A98F',
} as const
