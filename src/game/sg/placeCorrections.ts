// Local tenant audit, keyed by globally unique OSM element ID. A null building hides
// the fascia only. A closed location disappears from the map too. Evidence for each
// decision is recorded in docs/fidelity/2026-11-24-real-signs-audit.md.
export type PlaceCorrection = { building: number | null; name?: string; closed?: true }
export const placeCorrections: Readonly<Record<string, PlaceCorrection | undefined>> = {
  'osm:n3759784393': { building: 172814116 }, // Guiga, 134 Tanjong Pagar Road
  'osm:n3756850476': { building: 172814100 }, // Buko Nero, 126 Tanjong Pagar Road
  'osm:n6349196384': { building: null, closed: true }, // Bearded Bella, former tenant at 8 Craig
  'osm:n7184685091': { building: 172814330, name: 'Daejim' },
}
