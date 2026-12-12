import { CLOTHING_COLORS, HAIR_COLORS, SKIN_COLORS, hasHairPaint, type TailoredLook } from '../characters/look'
import styles from './GuestPlayer.module.css'

const colours = {
  skin: SKIN_COLORS, hair: HAIR_COLORS, top: CLOTHING_COLORS,
  bottom: CLOTHING_COLORS, shoes: CLOTHING_COLORS,
}

const slots = Object.keys(colours) as (keyof typeof colours)[]

export function OutfitColours({ outfit, onChange }: { outfit: TailoredLook; onChange: (next: TailoredLook | null) => void }) {
  return (
    <details className={styles.colours}>
      <summary>CUSTOM COLOURS</summary>
      {slots.map(slot => {
        if (slot === 'hair' && !hasHairPaint(outfit.head)) return null
        if (slot === 'skin' && outfit.head === 'moonshot') return null
        return (
          <div className={styles.palette} key={slot} role="group" aria-label={slot}>
            <strong>{slot.toUpperCase()} · {outfit[slot].toUpperCase()}</strong>
            {Object.entries({ default: '', ...colours[slot] }).map(([key, hex]) => (
              <button key={key} aria-label={`${slot} · ${key}`} title={key} aria-pressed={outfit[slot] === key}
                style={{ backgroundColor: hex }} onClick={() => {
                  const next = { ...outfit, [slot]: key }
                  onChange(slots.every(s => next[s] === 'default') ? null : next)
                }}>
                {!hex && '↺'}
              </button>
            ))}
          </div>
        )
      })}
    </details>
  )
}
