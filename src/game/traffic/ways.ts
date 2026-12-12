import type { Way } from './lanes'

const oneWay = (id: number, offset: Way['offset']): Way => ({ id, oneway: 'yes', offset })
const southOffsets = new Map<number, Way['offset']>([
  [538922849, 0.8],
  [665485312, [1, 0]],
  [665485313, 0],
])
const craig = [752084776, 633183706, 641073304, 633183707]
  .map((id): Way => ({ id, oneway: 'no', reverse: true }))
const north = [652572546, 665485314, 481596966, 665485311, 538922847]
  .map((id) => oneWay(id, id === 481596966 ? [-0.15, -1.05] : id === 652572546 ? -0.4 : -0.15))

export const rafflesWays = {
  // Enter from Fullerton Square and leave via Synagogue Street, out of sight from Boat Quay.
  'battery-chulia': [
    oneWay(633398275, -1.55), oneWay(836659054, -1.55),
    ...[479332226, 798221355, 1200991649, 23132204, 747798873, 477957447, 477957448, 633295966, 22034471]
      .map((id) => oneWay(id, -1.55)),
    oneWay(633299535, [-1.55, 1.4]),
    { id: 22920818, oneway: 'no', offset: 0.45 },
    oneWay(126520588, 0),
  ],
  // Enter via Collyer Quay. The left lane of Chulia turns onto Phillip Street.
  'dalmeida-market': [
    oneWay(747787064, 1), oneWay(747810837, 0),
    ...[827210936, 747810835, 23132205, 747810836, 22921314, 747787066, 747787065, 633419647, 747798875, 747798874, 738898809]
      .map((id) => oneWay(id, 0.4)),
    oneWay(738898808, 1.45),
    oneWay(747798873, 1.85), oneWay(477957447, 1.85),
    oneWay(22921317, [0.65, 0]), oneWay(666811291, 0), oneWay(747792287, 0), oneWay(666811292, 0), oneWay(666811293, 0), oneWay(477933142, 0), oneWay(663073352, 0),
  ],
} satisfies Record<string, readonly Way[]>

export const tanjongPagarWays = {
  'tanjong-pagar-south': [
    652384715, 538922849, 665485312, 665485313, 762804279, 641073307,
    538922850, 749414772, 641073310, 645263377, 640333890,
  ].map((id) => oneWay(id, southOffsets.get(id) ?? -0.55)),
  'craig-tanjong-pagar-north': [...craig, ...north],
}

export const marinaBayWays = {
  'esplanade-fullerton-south': [763010995, 35037537, 173779732, 22919331, 670664313].map((id) => oneWay(id, 1.5)),
  'fullerton-esplanade-north': [479332225, 634751407, 1124074831, 173779730, 528539591, 35037538].map((id) => oneWay(id, 1.5)),
}
