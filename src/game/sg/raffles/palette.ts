// Local supporting tones for Raffles Place, derived from design.md §3 and src/lib/palette.ts.
// New world colours go here or in the shared palette, never inline.

export const R = {
  // pavilion
  PAVILION_IVORY: '#E7E5D7',
  PAVILION_CORNICE: '#F3EFDF',
  PAVILION_RELIEF: '#CBCDBF',
  PAVILION_SLATE: '#3C514F',
  PAVILION_PLINTH: '#939891',
  PAVILION_ROOF: '#899D94',
  PAVILION_RECESS: '#344540',
  PAVILION_STAIR_CHEEK: '#A4B6AE',
  PAVILION_STEP: '#A7ABA3',

  // boards
  BOARD_BG: '#184B47',
  BOARD_TEXT: '#FFEFCD',
  BOARD_GLOW: '#64583F',
  EXIT_BOARD_BG: '#F1DEAF',
  EXIT_BOARD_TEXT: '#235050',

  // city: building tones are picked by id, so order matters
  OFFICE_STONE: ['#B5CAC9', '#829FAE', '#ABB3AE', '#A8BFCE', '#CEC5B3', '#8DADAD'],
  QUAY_PASTEL: ['#D9B685', '#A7BBAC', '#D2A092', '#D9C8A6'],
  QUAY_ROOF: '#AB694F',
  QUAY_ROOF_TOP: '#AE7058',
  RIVER: '#609C9C',
  LAWN: '#A8B69A',
  FOOTPATH: '#CABDA9',
  ROAD: '#62676C',
  GROUND: '#BAAF9C',

  // park and street furniture
  BRASS: '#9B8761',
  ENAMEL: '#345754',
  STONE: '#D8D0BB',
  SEAT_LEG: '#A3A294',
  SEAT_SLAT: '#986C47',
  LAWN_KERB: '#ABB0A1',
  PLANTER_GREEN: '#779456',
  PARK_SIGN_PLINTH: '#82938A',
  BED_KERB: '#BFBCAC',
  BUSH_FLOWER: '#CB8A78',
  BOLLARD: '#858C86',
  LAMP_LIGHT: '#FFE2AB',

  // canteen
  CANTEEN_WALL: '#C18A65',
  CANTEEN_WINDOW: '#42564D',
  CANTEEN_COUNTER: '#508577',
  CANTEEN_ROOF: '#9D6046',
  CANTEEN_FASCIA: '#9F5138',
  CANTEEN_SIGN: '#9C4C34',
  CANTEEN_CABINET: '#8D9F9A',
  MENU_RICE: '#EEE3BC',
  MENU_KOPI: '#E5D8B6',
  MENU_INK: '#364A3F',
  CUP: '#C98748',
  CUP_RIM: '#ECE2C8',
  BOWL: '#D8C8A7',
  BOWL_FOOD: '#BB8544',

  // arcade and lunch tables
  ARCADE_ROOF: '#B5BAB1',
  ARCADE_ROOF_CAP: '#D4DDD3',
  ARCADE_COLUMN: '#889594',
  UMBRELLA_OCHRE: '#C48452',
  UMBRELLA_RUST: '#AF5F47',
  UMBRELLA_UNDERSIDE: '#F0CC91',
  STOOL_TOP: '#A46D4D',
  TABLE_CUP: '#E9DEBF',
} as const
