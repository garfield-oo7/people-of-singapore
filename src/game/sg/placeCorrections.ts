// Local tenant audit, keyed by globally unique OSM element ID. A null building hides
// the fascia only. A closed location disappears from the map too. Evidence for each
// decision is recorded in docs/fidelity/2026-11-24-real-signs-audit.md.
export type PlaceCorrection = { building: number | null; name?: string; closed?: true }
export const placeCorrections: Readonly<Record<string, PlaceCorrection | undefined>> = {
  'osm:w106193388': { building: null, name: '30 Raffles Place' },
  'osm:w106193390': { building: null, name: 'Bank of China Building' }, // 4 Battery Road
  'osm:n4302906353': { building: null, name: 'Duxton Reserve Singapore' },
  'osm:n6348180686': { building: null, closed: true }, // former Six Senses listing at the same address
  'osm:n11918907392': { building: null }, // Little Glass Stand, unconfirmed portico entrance
  'osm:n3759784409': { building: 172815297 }, // 5 The Moments Cafe, 73 Tanjong Pagar Road
  'osm:n10135477917': { building: null }, // 5thelement, 73 Duxton Road
  'osm:n10277272612': { building: 172815285 }, // Anju, 62 Tras Street
  'osm:n4745227697': { building: null }, // Atlante, 39 Duxton Road
  'osm:n3759866017': { building: null, closed: true }, // Bam Tapas Sake Bar, 38 Tras Street
  'osm:n6349196383': { building: 172892292 }, // Baristart Coffee Singapore, 65 Tras Street
  'osm:n6349196384': { building: null, closed: true }, // Bearded Bella, 7A Craig Road
  'osm:n3759784389': { building: null }, // Blues Tavern, 104 Tanjong Pagar Road
  'osm:n4745227702': { building: 172814414 }, // Bottoms Pub, 46 Duxton Road
  'osm:n4745192796': { building: null }, // Bourbon Street, 72 Duxton Road
  'osm:n10277272712': { building: null, name: 'Brasserie Gavroche', closed: true }, // Brasserie Gaurocke, 66 Tras Street
  'osm:n3756850476': { building: 172814100 }, // Buko Nero, 128 Tanjong Pagar Road
  'osm:n10277272713': { building: null, name: 'Café & Bar Gavroche', closed: true }, // Cafe & Bar Gaurocre, 69 Tras Street
  'osm:n13685988601': { building: 172815274 }, // Cafe Mary Grace, 52 Tras Street
  'osm:n10277272714': { building: null, closed: true }, // Chef’s Table, 61 Tras Street
  'osm:n7184649863': { building: null }, // Chug Chug, 114 Tanjong Pagar Road
  'osm:n10277272610': { building: 172815269 }, // Club Famous, 44 Tras Street
  'osm:n12506869801': { building: null }, // Club Rangoon, 76 Duxton Road
  'osm:n7184685091': { building: null, name: 'Daejim', closed: true }, // Daejin, 4 Craig Road
  'osm:n4745227705': { building: 172814509 }, // Don-Don, 61 Duxton Road
  'osm:n3759786768': { building: null, closed: true }, // Drury Lane, 94 Tanjong Pagar Road
  'osm:n3759869444': { building: 172814446 }, // Etna, 49 Duxton Road
  'osm:n10277272614': { building: null, closed: true }, // Euphoria, 76 Tras Street
  'osm:n6477913285': { building: 172815268 }, // Five Oars, 43 Tanjong Pagar Road
  'osm:n9893218554': { building: 172815287 }, // Fleur De Sel, 64 Tras Street
  'osm:n3759784392': { building: null, closed: true }, // Fluffy Dessert, 108 Tanjong Pagar Road
  'osm:n9893218536': { building: null, closed: true }, // Frenchie, 81 Tras Street
  'osm:n9893218539': { building: null, closed: true }, // GattOpardo, 34 Tras Street
  'osm:n10277273809': { building: null, closed: true }, // Goho, 53 Duxton Road
  'osm:n3759784393': { building: 172814116 }, // Guiga Korean BBQ, 132 Tanjong Pagar Road
  'osm:n10277272616': { building: null, closed: true }, // Gyutan-Tan, 41 Tras Street
  'osm:n10277272613': { building: null }, // Haewon, 74 Tras Street
  'osm:n10277272710': { building: 172815281 }, // Hamamoto, 58 Tras Street
  'osm:n6622963987': { building: null, closed: true }, // Heart of Darkness Singapore, 55 Tras Street
  'osm:n3756853414': { building: null }, // Inaho's Kitchen Bar, 60 Duxton Road
  'osm:n7184685093': { building: 172814173 }, // Izakaya Niningashi, 2 Craig Road
  'osm:n7184685092': { building: null, closed: true }, // Izakaya Sazangaku, 3 Craig Road
  'osm:n4745227703': { building: null, closed: true }, // Katsumata, 47 Duxton Road
  'osm:n3759800124': { building: null, closed: true }, // Kko Kko Nara, 68 Tanjong Pagar Road
  'osm:n12556244356': { building: 172815265 }, // Latido, 40 Tras Street
  'osm:w878101676': { building: 878101676, name: 'Casa Latteria' }, // Latteria, 40 Duxton Hill
  'osm:n3759786769': { building: null, closed: true }, // Leopold, 96 Tanjong Pagar Road
  'osm:n3756874774': { building: null, closed: true }, // Meatchelin, 66 Tanjong Pagar Road
  'osm:n6510909486': { building: 172814550 }, // Monument Lifestyle, 75 Duxton Road
  'osm:n10277272410': { building: null }, // Mul Gogi, 48 Tras Street
  'osm:n3759797737': { building: 172815286 }, // O.BBa, 63 Tanjong Pagar Road
  'osm:n3759784394': { building: null }, // OCNZ On Dol, 95 Tanjong Pagar Road
  'osm:n3759784408': { building: null }, // Obba Jjajang, 77 Tanjong Pagar Road
  'osm:n7184649861': { building: null }, // Ramen Masamune, 84 Tanjong Pagar Road
  'osm:n10307778609': { building: 172814476 }, // Rappu, 52 Duxton Road
  'osm:n11327786569': { building: null }, // Sago house, 37 Duxton Hill
  'osm:n7184649881': { building: 172814561 }, // September Coffee, 8 Craig Road
  'osm:n3759784402': { building: 172815305 }, // Sin Manbok, 81 Tanjong Pagar Road
  'osm:n10277272909': { building: null, closed: true }, // So Seoul, 49 Tras Street
  'osm:n3759784404': { building: null }, // Super Star K BBQ, 75 Tanjong Pagar Road
  'osm:n4745227701': { building: null }, // Superstar, 45 Duxton Road
  'osm:n3759797739': { building: 172814565 }, // Supulae Korean BBQ, 80 Tanjong Pagar Road
  'osm:n10277272711': { building: null, closed: true }, // Sushi Mitsuya, 60 Tras Street
  'osm:n3759786770': { building: 172815291 }, // Tanjong Hwaro, 67 Tanjong Pagar Road
  'osm:n3712342602': { building: null }, // Tendon Ginza Itsuki, 101 Tanjong Pagar Road
  'osm:n3759833526': { building: null, closed: true }, // Teppan Happou Kenji, 99 Tanjong Pagar Road
  'osm:n10277272609': { building: 172815267 }, // Teppan Works, 42 Tras Street
  'osm:n10277272709': { building: null, closed: true }, // Terra, 54 Tras Street
  'osm:n3759784405': { building: 172815314 }, // The Blue Ginger, 97 Tanjong Pagar Road
  'osm:n4745227693': { building: null, closed: true }, // The GogiJip, 72 Tanjong Pagar Road
  'osm:n3756878282': { building: null }, // The New Harbor Cafe And Bar, 116 Tanjong Pagar Road
  'osm:n3759797740': { building: null }, // The Obelisk, 61 Tanjong Pagar Road
  'osm:n7184685090': { building: null, closed: true }, // Twins Chicken, 7 Craig Road
  'osm:n7184685099': { building: null }, // Unlimited Tanjong Buffet, 93 Tanjong Pagar Road
  'osm:n3759789270': { building: 172814594 }, // Yakiniku Don-Don, 90 Tanjong Pagar Road
  'osm:n6920275985': { building: 172814136 }, // lucha loco, 15 Duxton Hill
  'osm:n14094499401': { building: null }, // 10 Design, 41 Duxton Hill
  'osm:n3759784387': { building: null, closed: true }, // Best Wash, 106 Tanjong Pagar Road
  'osm:n3756813814': { building: null }, // Bonheur Patisserie, 70 Duxton Road
  'osm:n4745192785': { building: 172815307 }, // Cang-Ai Wedding, 85 Tanjong Pagar Road
  'osm:n3759797733': { building: null }, // Chakra, 76 Tanjong Pagar Road
  'osm:n4745227692': { building: null, closed: true }, // Charm Beauty Zone, 92 Tanjong Pagar Road
  'osm:n3759784391': { building: null }, // EES Freight Services Pte Ltd, 110 Tanjong Pagar Road
  'osm:n4745227690': { building: null }, // Face the Facts, 102 Tanjong Pagar Road
  'osm:n10277272615': { building: null, closed: true }, // Homie Hair, 57 Tras Street
  'osm:n3759784395': { building: null }, // La Belle Couture, 87 Tanjong Pagar Road
  'osm:n4745227696': { building: null }, // Long Zhong, 36 Duxton Road
  'osm:n4745227704': { building: null }, // Mi Cara Spa, 54 Duxton Road
  'osm:n3759784398': { building: 172815310 }, // Michael Trio, 91 Tanjong Pagar Road
  'osm:n3759797732': { building: null }, // Miss Korean Hair & Nail, 59 Tanjong Pagar Road
  'osm:n4745227699': { building: null, closed: true }, // Pheim Asset Management, 42 Duxton Road
  'osm:n3759784396': { building: null, closed: true }, // Seasons Glamour, 79 Tanjong Pagar Road
  'osm:n10277272715': { building: null, closed: true }, // Singapore Shipping Association, 59 Tras Street
  'osm:n4745227698': { building: null, closed: true }, // Sprout, 41 Duxton Road
  'osm:n3759784386': { building: null }, // The Centre Stage, 100 Tanjong Pagar Road
  'osm:n3759797741': { building: null }, // Vivo Diamonds, 57 Tanjong Pagar Road
  'osm:n10277273711': { building: 172814249 }, // Weber, 34 Duxton Road
  'osm:n10277272617': { building: null, closed: true }, // Wedding Design, 35 Tras Street
}
