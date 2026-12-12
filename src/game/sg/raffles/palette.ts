// Local supporting tones for Raffles Place, derived from design.md §3 and src/lib/palette.ts.
// New world colours go here or in the shared palette, never inline.

export const R = {
  GRANITE: '#A7A8A7',
  GRANITE_JOINT: '#919391',
  SEAT_FACE: '#353632',
  SEAT_CAP: '#727776',
  CANOPY_GOLD: '#D8BD82',
  IRON: '#43464A',
  UOB_STONE: '#BBC0C2',
  HYDRANT: '#A64742',
  VERDIGRIS: '#789284',
  RED_GRANITE: '#81594E',
  BRONZE: '#6B614A',
  PATINA: '#907C6D',
  BRONZE_LIGHT: '#D5BCA1',
  BRONZE_DARK: '#3D312C',
  DRUM: '#69686B',
  CLERESTORY: '#8A9FA2',
  ALUMINIUM: '#A8AEB6',
  BLUE_GLASS: '#5883A7',
  DARK_GLASS: '#495D72',
  SEA_GLASS: '#629398',
  ROSE_GRANITE: '#A78F90',
  PODIUM_GLASS: '#24664D',
  // The Arcade's warm grey concrete and its dark entrance recess
  ARCADE_STONE: '#CDC7B9',
  ARCADE_RECESS: '#2D3436',
  // Ocean Financial Centre's pale canopy glass
  OFC_CANOPY: '#DDE4E3',
  // pavilion
  PAVILION_IVORY: '#DADEDF',
  PAVILION_CORNICE: '#EBEFF0',
  PAVILION_RELIEF: '#BFC6C7',
  PAVILION_SLATE: '#3C514F',
  PAVILION_PLINTH: '#939891',
  PAVILION_ROOF: '#474D52',
  PAVILION_RECESS: '#344540',
  PAVILION_STAIR_CHEEK: '#A4B6AE',
  PAVILION_STEP: '#A7ABA3',

  // boards
  BOARD_BG: '#184B47',
  BOARD_TEXT: '#FFEFCD',
  BOARD_GLOW: '#64583F',

  // city: building tones are picked by id, so order matters
  OFFICE_STONE: ['#B5CAC9', '#829FAE', '#ABB3AE', '#A8BFCE', '#CEC5B3', '#8DADAD'],
  QUAY_PASTEL: ['#D9B685', '#A7BBAC', '#D2A092', '#D9C8A6'],
  QUAY_PAVERS: '#BA8F79',
  QUAY_BLUE: '#254E94',
  QUAY_ROOF: '#C16C4E',
  RIVER: '#909987',
  LAWN: '#A8B69A',
  FOOTPATH: '#AFB0AF',
  ROAD_PAINT: '#E3E4DD',
  KERB_YELLOW: '#DFB74E',
  LOBBY_GLASS: '#446770',
  STREET_LEAF: '#526E45',
  ROAD: '#62676C',
  GROUND: '#A1A2A1',

  // park and street furniture
  PLANTER_GREEN: '#779456',
  LAMP_LIGHT: '#FFE2AB',

  // Ice cream cart
  UMBRELLA_RUST: '#AF5F47',
} as const
