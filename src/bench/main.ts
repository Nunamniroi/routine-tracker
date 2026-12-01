// Тимчасова сторінка для QA №5: скільки коштує одна відмітка на довгій історії на цьому пристрої.
// Робить ті самі обчислення, що App + «Сьогодні» на кожну зміну даних. Сховища не торкається.
import { globalStreak, habitStreak, dayNeed, dayParts, activeHabits, bestValue, isMandatory } from '../lib/streaks'
import { earnedNow } from '../lib/achievements'
import { addDays } from '../lib/date'
import type { Habit, State } from '../lib/types'

const T = '2026-12-01'
function mkState(years: number): State {
  const start = addDays(T, -Math.round(years * 365))
  const habits: Habit[] = Array.from({ length: 11 }, (_, i) => ({ id: 'h' + i, name: 'h' + i, routine: i < 6 ? 'morning' : 'evening', kind: i % 3 ? 'check' : 'time', schedule: i === 9 ? { type: 'perWeek', n: 3 } : { type: 'daily' }, createdAt: start, order: i }))
  const s: State = { version: 1, habits, abstains: [], days: {}, pauses: [], onboarded: true, settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } } }
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let k = start; k <= T; k = addDays(k, 1)) { s.days[k] = { entries: {} }; habits.forEach(h => { if (rnd() < 0.8) s.days[k].entries[h.id] = { done: true, value: h.kind === 'time' ? 300 : undefined } }) }
  return s
}
function oneTap(s: State) {
  earnedNow(s, T, Date.now())
  globalStreak(s, T); dayParts(s, T); dayNeed(s, T); dayNeed(s, T)
  activeHabits(s).forEach(h => { habitStreak(s, h, T); bestValue(s, h.id); isMandatory(s, h, T) })
}
function measure(s: State): number {
  const xs: number[] = []
  for (let i = 0; i < 7; i++) { const t = performance.now(); oneTap(s); xs.push(performance.now() - t) }
  xs.sort((a, b) => a - b)
  return xs[3] // медіана
}
// Калібрування на комп'ютері (Chrome, 4× сповільнення): цей вимір 11 / 47 / 146 мс, а справжня відмітка
// в застосунку 50 / 114 / 418 мс (0,1 / 1 / 3 роки) — разом з екраном приблизно в 2,8 раза довше.
const K = 2.8

const out = document.getElementById('out')!
const btn = document.getElementById('go') as HTMLButtonElement
btn.onclick = async () => {
  btn.disabled = true
  const rows: [string, number][] = []
  for (const y of [0.1, 1, 2, 3]) {
    out.textContent = `Рахую ${y} р. історії…`
    await new Promise(r => setTimeout(r, 50))
    rows.push([y < 1 ? 'кілька тижнів' : `${y} ${y === 1 ? 'рік' : 'роки'}`, measure(mkState(y))])
  }
  out.innerHTML = '<table><tr><th>Історія</th><th>Обчислення на 1 відмітку</th></tr>'
    + rows.map(([n, ms]) => `<tr><td>${n}</td><td>${ms.toFixed(0)} мс · відмітка ≈ ${Math.round(ms * K)} мс</td></tr>`).join('')
    + '</table><p style="margin-top:12px">До ~100 мс відмітка відчувається миттєвою, від ~300 мс — помітне підвисання. Надішли скріншот цієї таблиці.</p>'
  btn.disabled = false
}
