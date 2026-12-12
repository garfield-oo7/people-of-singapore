// The plaza and finger tips are estimated from the July 2018 Merlion Park and March 2026
// One Fullerton views. Arup gives a 62 m highest point and an approximately 80 m roof.
export const museumCentre = { x: 535, z: 64 }

// Tip bearings are clockwise from geographic north. Each entry gives the tip bearing in degrees, then its radius, elevation and half-width in metres.
export const museumFingers = [
  [78, 42, 46, 5.5], [122, 41, 44, 6], [163, 41, 40, 5.5],
  [204, 30, 30, 5], [246, 32, 36, 5.6], [278, 33, 34, 5.4],
  [308, 36, 32, 5.5], [335, 39, 30, 4.5], [2, 43, 62, 4.6], [40, 43, 51, 5.3],
] as const
