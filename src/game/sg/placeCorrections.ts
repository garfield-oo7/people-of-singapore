// Local tenant audit, keyed by globally unique OSM element ID. A null building hides
// the fascia only. Omit building to retain the existing assignment. Closed locations
// disappear from the map. See the dated street-front audits under docs/fidelity/.
export type PlaceCorrection = { building?: number | null; name?: string; closed?: true; entrance?: readonly [number, number] }
export const placeCorrections: Readonly<Record<string, PlaceCorrection | undefined>> = {
  'osm:w171975666': { building: null, name: 'Tanjong Pagar Plaza Market and Food Centre' }, // dedicated market board
  'osm:n3980085396': { building: null, name: 'Mogambo Bar & Restaurant' },
  'osm:n11813192969': { building: null, name: 'Bacha Coffee' },
  'osm:n11813192672': { building: null, name: 'The Whisky Distillery' },
  'osm:n5458627121': { building: null, name: 'LiHO' }, // Far East Square
  'osm:n3759836751': { building: null, closed: true }, // former Foong Kee Coffee Shop
  'osm:n4882160421': { building: null, closed: true }, // former Potato Head
  'osm:n3980055545': { building: null, closed: true }, // former DC Comics Super Heroes Cafe
  'osm:n5671844222': { building: null, closed: true }, // former The Black Swan
  'osm:n6370355519': { building: null, closed: true }, // former Gallery & Co.
  'osm:n1572429498': { building: null, closed: true }, // former No Signboard Seafood at Esplanade
  'osm:n9671017227': { building: null, closed: true }, // retired Park Bench Deli pin
  'osm:n6361799518': { name: 'PAUL' },
  'osm:n5139616922': { name: 'Palm Beach Seafood' },
  'osm:n3157711955': { name: 'OverEasy' },
  'osm:n11754949235': { building: null, name: 'HighHouse' },
  'osm:w47298639': { building: null, name: 'Maxwell Food Centre' },
  'osm:n3324020268': { building: null, closed: true }, // former 1-Altitude viewing gallery
  'osm:n2231979054': { building: null, closed: true }, // former 1-Altitude rooftop bar
  'osm:n5350998121': { building: null, closed: true }, // former Altimate
  'osm:n3712267573': { building: null, closed: true }, // former Me@OUE
  'osm:n6939018370': { building: null, closed: true }, // former Neko no Niwa
  'osm:n12631752801': { building: null, closed: true }, // duplicate Clan Hotel note, retain w713903742
  'osm:n9025155167': { building: null, closed: true }, // duplicate Mondrian pin, retain w975274150
  'osm:n4302905867': { building: null, closed: true }, // former New Majestic Hotel
  'osm:n8356972124': { building: null, closed: true }, // former NINETEEN80
  'osm:n2735583358': { building: null, closed: true }, // former Tippling Club
  'osm:n10121106718': { building: null, closed: true }, // former db Bistro & Oyster Bar
  'osm:n6385321985': { building: null, closed: true }, // Jing, former #01-02/03
  'osm:n4543655089': { building: null, closed: true }, // Issho Izakaya, former #01-05
  'osm:n6385322385': { building: null, closed: true }, // Little Sheep, former #01-05
  'osm:n6385322386': { building: null, closed: true }, // Cone Jipangyi, former One Fullerton outlet
  'osm:n9061703517': { building: null, closed: true }, // Bistro Aseana, former #01-11
  'osm:n6358007834': { building: null, closed: true }, // former Pelican, One Fullerton #01-01
  'osm:n3759784399': { building: null, closed: true }, // former Singkoba listing, 83 Tanjong Pagar Road
  'osm:n3759789268': { building: 172815289, entrance: [22.26, -88.7] }, // Cha Rim, 65 Tanjong Pagar Road
  'osm:n3759833732': { building: 172814557, entrance: [20.60, -115.51] }, // Yixing Xuan, 78 Tanjong Pagar Road
  'osm:n11352862203': { building: 172814507, entrance: [-57.58, -48.02] }, // Routine, 60 Duxton Road
  'osm:n3980085399': { building: 126012585 }, // The Penny Black, 26/27 Boat Quay
  'osm:n3756952871': { building: 126012559, name: 'Harry’s' },
  'osm:w106193388': { building: null, name: 'BNI Tower' },
  'osm:w106193390': { building: null, name: 'Bank of China Building' }, // 4 Battery Road
  'osm:n4302906353': { building: null, name: 'Duxton Reserve Singapore', entrance: [-38.4, -138.7] },
  'osm:n6348180686': { building: null, closed: true }, // former Six Senses listing at the same address
  'osm:n11918907392': { building: null }, // Little Glass Stand, unconfirmed portico entrance
  'osm:n3759784409': { building: 172815297 }, // 5 The Moments Cafe, 73 Tanjong Pagar Road
  'osm:n10135477917': { building: null }, // 5thelement, 73 Duxton Road
  'osm:n10277272612': { building: null, closed: true }, // former Anju listing, 62 Tras Street
  'osm:n4745227697': { building: null }, // Atlante, 39 Duxton Road
  'osm:n3759866017': { building: null, closed: true }, // Bam Tapas Sake Bar, 38 Tras Street
  'osm:n6349196383': { building: 172892292, entrance: [80.89, -28.44] }, // Baristart Coffee Singapore, 65 Tras Street
  'osm:n6349196384': { building: null, closed: true }, // Bearded Bella, 7A Craig Road
  'osm:n3759784389': { building: null }, // Blues Tavern, 104 Tanjong Pagar Road
  'osm:n4745227702': { building: 172814414 }, // Bottoms Pub, 46 Duxton Road
  'osm:n4745192796': { building: null }, // Bourbon Street, 72 Duxton Road
  'osm:n10277272712': { building: null, name: 'Brasserie Gavroche', closed: true }, // Brasserie Gaurocke, 66 Tras Street
  'osm:n3756850476': { building: 172814100 }, // Buko Nero, 126 Tanjong Pagar Road
  'osm:n10277272713': { building: null, name: 'Café & Bar Gavroche', closed: true }, // Cafe & Bar Gaurocre, 69 Tras Street
  'osm:n13685988601': { building: 172815274 }, // Cafe Mary Grace, 52 Tras Street
  'osm:n10277272714': { building: null, closed: true }, // Chef’s Table, 61 Tras Street
  'osm:n7184649863': { building: null }, // Chug Chug, 114 Tanjong Pagar Road
  'osm:n10277272610': { building: 172815269 }, // Club Famous, 44 Tras Street
  'osm:n12506869801': { building: null }, // Club Rangoon, 76 Duxton Road
  'osm:n7184685091': { building: null, name: 'Daejim', closed: true }, // Daejin, 4 Craig Road
  'osm:n4745227705': { building: 172814509, name: 'Wa Don-Don' }, // Don-Don, 61 Duxton Road
  'osm:n3759786768': { building: null, closed: true }, // Drury Lane, 94 Tanjong Pagar Road
  'osm:n3759869444': { building: 172814446, name: 'Etna Italian Restaurant' }, // Etna, 49 Duxton Road
  'osm:n10277272614': { building: null, closed: true }, // Euphoria, 76 Tras Street
  'osm:n6477913285': { building: 172815268, name: 'Five Oars Coffee Roasters' }, // Five Oars, 43 Tanjong Pagar Road
  'osm:n9893218554': { building: 172815287, name: 'Fleur de Sel' }, // Fleur De Sel, 64 Tras Street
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
  'osm:n3759797737': { building: 172815286, name: 'OBBA BBQ' }, // O.BBa, 63 Tanjong Pagar Road
  'osm:n3759784394': { building: null }, // OCNZ On Dol, 95 Tanjong Pagar Road
  'osm:n3759784408': { building: null }, // Obba Jjajang, 77 Tanjong Pagar Road
  'osm:n7184649861': { building: null }, // Ramen Masamune, 84 Tanjong Pagar Road
  'osm:n10307778609': { building: 172814476, name: 'RAPPU' }, // Rappu, 52 Duxton Road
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
  'osm:n6920275985': { building: 172814136, name: 'Lucha Loco' }, // lucha loco, 15 Duxton Hill
  'osm:n14094499401': { building: null }, // 10 Design, 41 Duxton Hill
  'osm:n3759784387': { building: null, closed: true }, // Best Wash, 106 Tanjong Pagar Road
  'osm:n3756813814': { building: null }, // Bonheur Patisserie, 70 Duxton Road
  'osm:n3759804153': { building: null, closed: true }, // former Cang-Ai Wedding location, 39 Tanjong Pagar Road
  'osm:n4745192785': { building: 172815307, entrance: [8.32, -29.22] }, // Cang-Ai Wedding, 85 Tanjong Pagar Road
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
  'osm:n10277273711': { building: null, closed: true }, // former Weber listing, 34 Duxton Road
  'osm:n10277272617': { building: null, closed: true }, // Wedding Design, 35 Tras Street
}
