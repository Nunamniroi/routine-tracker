// Демо-версія за адресою …/demo/: окрема іконка, окреме сховище й гарні вигадані дані для показу.
// Твої справжні дані (основна адреса) вона не читає й не змінює.
import type { Abstain, DayLog, Habit, State } from './types'
import { addDays, dayKey, diffDays } from './date'
import { earnedNow } from './achievements'

export const DEMO = typeof location !== 'undefined' && /\/demo(\/|$)/.test(location.pathname)

// усі ключі localStorage демо-версії з префіксом — щоб таймери, підказки й «уже привітали» не змішувались з основною
export function isolateDemoStorage() {
  if (!DEMO) return
  const P = 'demo:', S = Storage.prototype
  const get = S.getItem, set = S.setItem, rm = S.removeItem
  S.getItem = function (k: string) { return get.call(this, P + k) }
  S.setItem = function (k: string, v: string) { set.call(this, P + k, v) }
  S.removeItem = function (k: string) { rm.call(this, P + k) }
}

/** Дані демо «живі» відносно сьогодні: якщо їх згенеровано не сьогодні — генеруємо заново */
export const DEMO_DAY_KEY = 'demo-day'

export function makeDemoState(now: number): State {
  const T = dayKey(now, 4)
  let seed = 20251203
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const start = addDays(T, -75)
  const H = (id: string, name: string, routine: Habit['routine'], kind: Habit['kind'], order: number, extra: Partial<Habit> = {}): Habit =>
    ({ id, name, routine, kind, order, schedule: { type: 'daily' }, createdAt: start, ...extra })
  const habits: Habit[] = [
    H('d1', 'Склянка води', 'morning', 'check', 0),
    H('d2', 'Зарядка', 'morning', 'time', 1, { goal: 600, timerMode: 'both' }),
    H('d3', 'Медитація', 'morning', 'time', 2, { goal: 300, timerMode: 'both' }),
    H('d4', 'Прогулянка', 'evening', 'number', 3, { unit: 'км' }),
    H('d5', 'Читання', 'evening', 'time', 4, { goal: 900, timerMode: 'both' }),
    H('d6', 'Англійська', 'evening', 'check', 5, { schedule: { type: 'perWeek', n: 3 } }),
  ]
  const p = { d1: .95, d2: .85, d3: .7, d4: .7, d5: .8, d6: .45 } as Record<string, number>
  const val = (id: string) => id === 'd2' ? 420 + Math.round(rnd() * 12) * 30 : id === 'd3' ? 240 + Math.round(rnd() * 6) * 30
    : id === 'd5' ? 600 + Math.round(rnd() * 24) * 60 : id === 'd4' ? Math.round((1.5 + rnd() * 5) * 10) / 10 : undefined
  const notes = ['Гарний ранок', 'Втомився, але зробив', 'Багато роботи', 'Довга прогулянка з другом']
  const days: Record<string, DayLog> = {}
  for (let k = start; k < T; k = addDays(k, 1)) {
    const ago = Math.abs(diffDays(k, T)) // скільки днів тому
    if (ago >= 48 && ago <= 50) continue // пауза: хвороба
    const recent = ago <= 21, partial = ago === 9
    const entries: DayLog['entries'] = {}
    for (const h of habits) {
      let pr = recent ? Math.min(.97, p[h.id] + .15) : p[h.id]
      if (recent && (h.id === 'd2' || h.id === 'd5')) pr = 1 // пріоритетні в останні тижні — щодня
      if (partial && h.routine === 'evening') pr = 0 // один неповний день — пощада
      if (rnd() < pr) { const v = val(h.id); entries[h.id] = v == null ? { done: true } : { done: true, value: v } }
    }
    const d: DayLog = { entries }
    if (rnd() < .75) d.mood = Math.min(5, Math.max(2, Math.round(3 + rnd() * 2.4 - (partial ? 1 : 0))))
    if (rnd() < .08) d.note = notes[Math.floor(rnd() * notes.length)]
    days[k] = d
  }
  days[T] = { entries: { d1: { done: true }, d2: { done: true, value: 600 } } } // сьогодні: ранок почато, вечір попереду
  const DAY = 86400000, at = (daysAgo: number, h = 21) => { const d = new Date(now - daysAgo * DAY); d.setHours(h, 0, 0, 0); return d.getTime() }
  const A = (id: string, name: string, startAgo: number, rel: number[], order: number): Abstain =>
    ({ id, name, startAt: at(startAgo, 9), order, relapses: rel.map((r, i) => ({ at: at(r, 20 + (i % 3)), loggedAt: at(r, 20 + (i % 3)), trigger: ['Стрес', 'Компанія', 'Нудьга'][i % 3] })) })
  const state: State = {
    version: 1, habits, days,
    abstains: [A('a1', 'Солодке', 60, [41, 23], 0), A('a2', 'Соцмережі на ніч', 35, [30, 16, 6], 1), A('a3', 'Куріння', 140, [], 2)],
    pauses: [{ id: 'p1', from: addDays(T, -50), to: addDays(T, -48), reason: 'Хвороба' }],
    settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' }, rules: { morningMin: 2, eveningMin: 2, totalMin: 0, grace: true } },
    onboarded: true,
    mandatoryLog: [{ from: start, habitId: 'd2', on: true }, { from: start, habitId: 'd5', on: true }],
  }
  // уже зароблені медалі — одразу в стані, щоб при першому відкритті не сипались привітання
  state.achievements = Object.fromEntries(earnedNow(state, T, now).map(a => [a.id, now]))
  return state
}
