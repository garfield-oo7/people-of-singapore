import { WaterMaterial, waterRipples } from '../../scene/Water'
import { deckLength, halfDeck } from './layout'
import { beach } from './palette'

// Project the boardwalk into the rippled reflection without another scene draw.
const bridgeReflection = `
  float height = 1.5;
  float travel = (cameraPosition.y + height) / max(.01, -ray.y);
  vec2 deck = cameraPosition.xz + ray.xz * travel;
  float width = abs(deck.x + .45*a + .24*b);
  float bridge = (1. - smoothstep(${halfDeck.toFixed(2)} - .5, ${halfDeck.toFixed(2)} + .5, width))
    * smoothstep(0., 14., deck.y) * (1. - smoothstep(80., ${deckLength.toFixed(2)}, deck.y));
  col *= 1. - bridge * .44 * fade;
`

export function LagoonWater() {
  return <WaterMaterial tint={beach.sea} declarations={waterRipples}
    skySlopes="waterRipples(p, t, a, b) * fade" landmarks={bridgeReflection} />
}
