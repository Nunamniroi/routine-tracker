// QA: тести за правилами застосунку. Кожен тест має код правила (R-xx) — див. звіт тестування.
import { describe, expect, it } from 'vitest'
import type { Habit, State } from './types'
import { abstainStats, dayStatus, globalStreak, habitStreak, dayNeed, setMandatory, isMandatory } from './streaks'
import { addDays, dayKey } from './date'
import { earnedNow, tracks } from './achievements'
import { flameStage } from '../ui/Flame'

const T = '2026-11-24' // вівторок
const D = 86400000
const habit = (id: string, routine: 'morning' | 'evening', extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, routine, kind: 'check', schedule: { type: 'daily' }, createdAt: '2026-10-01', order: 0, ...extra })
const mk = (habits: Habit[]): State => ({
  version: 1, habits, abstains: [], days: {}, pauses: [], onboarded: true,
  settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } },
})
const done = (s: State, id: string, ...offsets: number[]) => {
  for (const o of offsets) { const k = addDays(T, -o); s.days[k] ??= { entries: {} }; s.days[k].entries[id] = { done: true } }
}
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)

describe('R-01 Межа дня', () => {
  it('за замовчуванням 04:00; налаштовується (06:00)', () => {
    expect(dayKey(new Date(2026, 10, 24, 3, 59))).toBe('2026-11-23')
    expect(dayKey(new Date(2026, 10, 24, 4, 0))).toBe('2026-11-24')
    expect(dayKey(new Date(2026, 10, 24, 5, 30), 6)).toBe('2026-11-23')
  })
})

describe('R-02..04 Стрік справи', () => {
  it('R-02 один пропуск — стрік живий і не росте; два поспіль — 0', () => {
    const h = habit('a', 'morning'); const s = mk([h])
    done(s, 'a', 1, 3, 4)          // 2 — пропуск
    expect(habitStreak(s, h, T).count).toBe(3)
    const s2 = mk([h]); done(s2, 'a', 3, 4) // 1 і 2 — пропуски
    expect(habitStreak(s2, h, T).count).toBe(0)
  })
  it('R-03 сьогодні ще не відмічено — не пропуск', () => {
    const h = habit('a', 'morning'); const s = mk([h]); done(s, 'a', 1, 2)
    expect(habitStreak(s, h, T)).toMatchObject({ count: 2, status: 'pending' })
  })
  it('R-04 дні тижня: дні поза розкладом не ламають (Пн/Ср/Пт)', () => {
    const h = habit('a', 'morning', { schedule: { type: 'weekdays', days: [0, 2, 4] } }); const s = mk([h])
    done(s, 'a', 1, 4, 6, 8) // пн 23, пт 20, ср 18, пн 16
    expect(habitStreak(s, h, T).count).toBe(4)
  })
  it('R-04b справа, створена вчора, — до створення пропусків немає', () => {
    const h = habit('a', 'morning', { createdAt: addDays(T, -1) }); const s = mk([h]); done(s, 'a', 1)
    expect(habitStreak(s, h, T).count).toBe(1)
  })
})

describe('R-05 N разів на тиждень', () => {
  const h = habit('w', 'evening', { schedule: { type: 'perWeek', n: 2 }, createdAt: '2026-10-05' })
  it('виконані тижні рахуються, поточний незавершений — не провал', () => {
    const s = mk([h]); done(s, 'w', 3, 4, 10, 11) // тижні 16–22 і 9–15 по 2 рази
    expect(habitStreak(s, h, T)).toMatchObject({ count: 2, unit: 'weeks' })
  })
  it('1 провалений тиждень — пощада, 2 — обнулення', () => {
    const s = mk([h]); done(s, 'w', 10, 11, 17, 18) // тиждень 16–22 провалений, 9–15 і 2–8 виконані
    expect(habitStreak(s, h, T).count).toBe(2)
    const s2 = mk([h]); done(s2, 'w', 17, 18) // 16–22 і 9–15 провалені
    expect(habitStreak(s2, h, T).count).toBe(0)
  })
})

describe('R-06 Пауза', () => {
  it('дні паузи не рахуються ні для справи, ні для загального стріку', () => {
    const m = habit('m', 'morning'), e = habit('e', 'evening'); const s = mk([m, e])
    done(s, 'm', 1, 5); done(s, 'e', 1, 5)
    s.pauses.push({ id: 'p', from: addDays(T, -4), to: addDays(T, -2), reason: 'Хвороба' })
    expect(habitStreak(s, m, T).count).toBe(2)
    expect(globalStreak(s, T).count).toBe(2)
  })
})

describe('R-07..11 Загальний стрік і правила дня', () => {
  const m = habit('m', 'morning'), e = habit('e', 'evening')
  it('R-07 повний день = ранок + вечір', () => {
    const s = mk([m, e]); done(s, 'm', 1, 2); done(s, 'e', 1, 2)
    expect(globalStreak(s, T).count).toBe(2)
  })
  it('R-08 один неповний — пощада, два поспіль — 0', () => {
    const s = mk([m, e]); done(s, 'm', 1, 2, 3); done(s, 'e', 1, 3)
    expect(globalStreak(s, T).count).toBe(2)
    const s2 = mk([m, e]); done(s2, 'm', 1, 2, 3); done(s2, 'e', 3)
    expect(globalStreak(s2, T).count).toBe(0)
  })
  it('R-09 порожній день — 0', () => {
    const s = mk([m, e]); done(s, 'm', 1, 3); done(s, 'e', 1, 3)
    expect(globalStreak(s, T).count).toBe(1)
  })
  it('R-10 пощаду вимкнено — неповний ламає', () => {
    const s = mk([m, e]); s.settings.rules = { morningMin: 1, eveningMin: 1, totalMin: 1, grace: false }
    done(s, 'm', 1, 2, 3); done(s, 'e', 1, 3)
    expect(globalStreak(s, T).count).toBe(1)
  })
  it('R-11 мінімум більший за заплановане — обрізається', () => {
    const s = mk([m, e]); s.settings.rules = { morningMin: 3, eveningMin: 3, totalMin: 6, grace: true }
    done(s, 'm', 1); done(s, 'e', 1)
    expect(dayStatus(s, addDays(T, -1), T)).toBe('full')
    expect(dayNeed(s, T)).toMatchObject({ morning: 1, evening: 1, total: 2 })
  })
  it('R-12 день, коли нічого не заплановано, стрік не ламає', () => {
    const wm = habit('wm', 'morning', { schedule: { type: 'weekdays', days: [0, 1, 2, 3, 4] } })
    const we = habit('we', 'evening', { schedule: { type: 'weekdays', days: [0, 1, 2, 3, 4] } })
    const s = mk([wm, we]); done(s, 'wm', 1, 4, 5); done(s, 'we', 1, 4, 5) // пн 23, пт 20, чт 19; сб/нд — вихідні
    expect(globalStreak(s, T).count).toBe(3)
  })
  it('R-12b справа «N разів на тиждень» не вимагається щодня для повного дня', () => {
    const wk = habit('wk', 'evening', { schedule: { type: 'perWeek', n: 3 } })
    const s = mk([m, wk]); done(s, 'm', 1, 2, 3); done(s, 'wk', 2) // вечір лише тижнева справа
    expect(globalStreak(s, T).count).toBe(3)
  })
  it('R-13 архівна справа не вимагається, але її відмітки зберігаються', () => {
    const old = habit('old', 'evening', { archived: true })
    const s = mk([m, e, old]); done(s, 'm', 1); done(s, 'e', 1)
    expect(dayStatus(s, addDays(T, -1), T)).toBe('full')
  })
})

describe('R-14..15 «Не роблю»', () => {
  const now = new Date(2026, 10, 24, 12).getTime()
  it('R-14 без пощади: зрив — з нуля, рекорд зберігається', () => {
    const st = abstainStats({ id: 'x', name: 'x', order: 0, startAt: now - 30 * D, relapses: [{ at: now - 5 * D, loggedAt: 0 }] }, now)
    expect(Math.floor(st.currentMs / D)).toBe(5)
    expect(Math.floor(st.recordMs / D)).toBe(25)
  })
  it('R-15 зрив заднім числом раніше за останній — поточна серія та сама', () => {
    const a = { id: 'x', name: 'x', order: 0, startAt: now - 30 * D, relapses: [{ at: now - 5 * D, loggedAt: 0 }] }
    const before = abstainStats(a, now)
    const after = abstainStats({ ...a, relapses: [...a.relapses, { at: now - 20 * D, loggedAt: 1 }] }, now)
    expect(after.currentMs).toBe(before.currentMs)
    expect(Math.floor(after.recordMs / D)).toBe(15)
  })
})

describe('R-16 Досягнення за поточною серією', () => {
  it('стрік обнулився — медалі зникли; пощада медалей не забирає', () => {
    const m = habit('m', 'morning'), e = habit('e', 'evening')
    const s = mk([m, e]); done(s, 'm', ...range(1, 10)); done(s, 'e', ...range(1, 10))
    expect(earnedNow(s, T, Date.now()).map(a => a.id)).toContain('global::10')
    const g = mk([m, e]); done(g, 'm', ...range(1, 10)); done(g, 'e', ...range(2, 10)) // вчора неповний
    expect(earnedNow(g, T, Date.now()).map(a => a.id)).toContain('global::7')
    const r = mk([m, e]); done(r, 'm', ...range(3, 10)); done(r, 'e', ...range(3, 10)) // 2 порожні дні
    expect(earnedNow(r, T, Date.now()).filter(a => a.scope === 'global')).toEqual([])
    expect(tracks(r, T, Date.now()).find(t => t.scope === 'global')!.best).toBe(8)
  })
})

describe('R-17 Вогник', () => {
  it('стадії на 0, 1, 3, 7, 14, 30, 60, 100 днів, далі без змін', () => {
    expect([0, 1, 2, 3, 6, 7, 13, 14, 29, 30, 59, 60, 99, 100, 500].map(flameStage))
      .toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7])
  })
})

describe('R-18 Рутина: «мінімум N справ», пріоритетні йдуть у мінімум першими', () => {
  const m1 = habit('m1', 'morning'), m2 = habit('m2', 'morning'), m3 = habit('m3', 'morning'), m4 = habit('m4', 'morning')
  const e1 = habit('e1', 'evening'), e2 = habit('e2', 'evening')
  const rules = (s: State, m: number, e: number) => { s.settings.rules = { morningMin: m, eveningMin: e, totalMin: 1, grace: true } }
  const Y = addDays(T, -1)
  const mark = (s: State, ...ids: string[]) => ids.forEach(id => setMandatory(s, id, true, '2026-10-01'))
  it('мінімум 3 і одна пріоритетна: вона + ще 2 будь-які', () => {
    const s = mk([m1, m2, m3, m4, e1]); rules(s, 3, 1); mark(s, 'm1')
    done(s, 'm2', 1); done(s, 'm3', 1); done(s, 'm4', 1); done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('partial')                  // 3 справи, але без пріоритетної
    done(s, 'm1', 2); done(s, 'm2', 2); done(s, 'e1', 2)
    expect(dayStatus(s, addDays(T, -2), T)).toBe('partial')     // пріоритетна є, але справ 2 з 3
    done(s, 'm1', 3); done(s, 'm2', 3); done(s, 'm3', 3); done(s, 'e1', 3)
    expect(dayStatus(s, addDays(T, -3), T)).toBe('full')
  })
  it('мінімум 3 і дві пріоритетні: обидві + 1 будь-яка (пріоритетні першими)', () => {
    const s = mk([m1, m2, m3, m4, e1]); rules(s, 3, 1); mark(s, 'm1', 'm2')
    done(s, 'm1', 1); done(s, 'm3', 1); done(s, 'm4', 1); done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('partial')                  // одна пріоритетна + 2 звичайні — мало
    done(s, 'm1', 2); done(s, 'm2', 2); done(s, 'm3', 2); done(s, 'e1', 2)
    expect(dayStatus(s, addDays(T, -2), T)).toBe('full')
  })
  it('мінімум 1 і дві пріоритетні: будь-яка одна з них; звичайна не замінює', () => {
    const s = mk([m1, m2, m3, e1]); rules(s, 1, 1); mark(s, 'm1', 'm2')
    done(s, 'm2', 1); done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('full')
    done(s, 'm3', 2); done(s, 'e1', 2)
    expect(dayStatus(s, addDays(T, -2), T)).toBe('partial')
  })
  it('мінімум 2 і дві пріоритетні: саме вони', () => {
    const s = mk([m1, m2, m3, e1]); rules(s, 2, 1); mark(s, 'm1', 'm2')
    done(s, 'm1', 1); done(s, 'm3', 1); done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('partial')
    done(s, 'm1', 2); done(s, 'm2', 2); done(s, 'e1', 2)
    expect(dayStatus(s, addDays(T, -2), T)).toBe('full')
  })
  it('мінімум 0 — рутина не вимагається, навіть з пріоритетними', () => {
    const s = mk([m1, m2, e1]); rules(s, 0, 1); mark(s, 'm1')
    done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('full')
  })
  it('скільки бракує і підпис рутини', () => {
    const s = mk([m1, m2, m3, m4, e1, e2]); rules(s, 3, 1); mark(s, 'm1', 'm2', 'e1', 'e2')
    expect(dayNeed(s, T)).toMatchObject({ morning: 3, evening: 1, total: 4 })
    expect(dayNeed(s, T).prio).toEqual([{ routine: 'morning', need: 2, names: ['m1', 'm2'] }, { routine: 'evening', need: 1, names: ['e1', 'e2'] }])
    done(s, 'm2', 0); done(s, 'm4', 0)
    expect(dayNeed(s, T).goal.morning).toEqual({ req: 3, done: 2, prReq: 2, prDone: 1 })
    expect(dayNeed(s, T)).toMatchObject({ morning: 1, evening: 1 })
  })
  it('без пріоритетних — як раніше', () => {
    const s = mk([m1, m2, e1]); done(s, 'm1', 1); done(s, 'e1', 1)
    expect(dayStatus(s, Y, T)).toBe('full')
  })
  it('пріоритет з дати не перераховує минулі дні', () => {
    const s = mk([m1, m2, e1]); done(s, 'm1', 3, 2, 1); done(s, 'e1', 3, 2, 1)
    setMandatory(s, 'm2', true, T)
    expect(isMandatory(s, m2, addDays(T, -1))).toBe(false)
    expect(isMandatory(s, m2, T)).toBe(true)
    expect(globalStreak(s, T).count).toBe(3)
    setMandatory(s, 'm2', false, T)
    expect(isMandatory(s, m2, T)).toBe(false)
  })
  it('пріоритетна не в розкладі не вимагається; «N на тиждень» не буває пріоритетною', () => {
    const wk = habit('wk', 'morning', { schedule: { type: 'weekdays', days: [0] } })
    const pw = habit('pw', 'evening', { schedule: { type: 'perWeek', n: 3 } })
    const s = mk([wk, m1, e1, pw]); setMandatory(s, 'wk', true, '2026-10-01'); setMandatory(s, 'pw', true, '2026-10-01')
    done(s, 'm1', 0); done(s, 'e1', 0)
    expect(dayStatus(s, T, T)).toBe('full')
    expect(isMandatory(s, pw, T)).toBe(false)
  })
})
