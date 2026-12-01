import { Icon } from './kit'

// Віхи, на яких вогник підростає: 1 → 100 днів, далі без змін
const STEPS = [1, 3, 5, 7, 10, 14, 21, 30, 45, 60, 90, 100]

/** 0..1 — наскільки «великий» вогник для цієї кількості днів */
export function flameLevel(days: number) {
  if (days < 1) return 0
  const i = STEPS.filter(n => days >= n).length - 1 // 0..11
  return (i + 1) / STEPS.length
}

/** Вогник, що росте з серією. min/max — розмір у px для 1-го і 100-го дня. */
export function Flame({ days, min, max, active = true, color }: { days: number; min: number; max: number; active?: boolean; color?: string }) {
  const lv = flameLevel(days)
  const size = Math.round(days < 1 ? min * 0.85 : min + (max - min) * lv)
  const glow = active && lv >= 0.5 ? ` drop-shadow(0 0 ${Math.round(2 + 6 * lv)}px rgba(255,110,30,${(0.25 + 0.45 * lv).toFixed(2)}))` : ''
  return (
    <span className={'flame' + (lv >= 1 ? ' max' : '')} style={{ width: size, height: size, filter: glow ? glow.trim() : undefined }} title={days >= 1 ? `${days}` : undefined}>
      <Icon name="flame" size={size} color={color ?? (active && days >= 1 ? 'var(--fire)' : 'var(--muted)')} />
    </span>
  )
}
