// QA: R-19..R-21 — календар справи, «коротко», підсумок року
import { describe, expect, it } from 'vitest'
import type { Habit, State } from './types'
import { addDays } from './date'
import { comebacks, glance, habitDay, habitRatio, pct, yearReview } from './insights'

const T = '2026-11-24' // вівторок
const habit = (id: string, extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, routine: 'morning', kind: 'check', schedule: { type: 'daily' }, createdAt: '2026-10-01', order: 0, ...extra })
const mk = (habits: Habit[]): State => ({
  version: 1, habits, abstains: [], days: {}, pauses: [], onboarded: true,
  settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } },
})
const done = (s: State, id: string, ...offsets: number[]) => {
  for (const o of offsets) { const k = addDays(T, -o); s.days[k] ??= { entries: {} }; s.days[k].entries[id] = { done: true } }
}

describe('R-19 Календар справи', () => {
  it('стан дня: виконано / пропуск / сьогодні відкрито / поза розкладом / пауза / до створення', () => {
    const h = habit('a', { schedule: { type: 'weekdays', days: [0, 1] } }) // пн, вт
    const s = mk([h]); s.pauses = [{ id: 'p', from: '2026-11-16', to: '2026-11-17', reason: '' }]
    done(s, 'a', 1) // пн 23
    expect(habitDay(s, h, addDays(T, -1), T)).toBe('done')
    expect(habitDay(s, h, T, T)).toBe('open')
    expect(habitDay(s, h, addDays(T, -2), T)).toBe('off')      // нд
    expect(habitDay(s, h, '2026-11-17', T)).toBe('paused')
    expect(habitDay(s, h, '2026-11-10', T)).toBe('missed')     // вт
    expect(habitDay(s, h, '2026-09-29', T)).toBe('before')
    expect(habitDay(s, h, addDays(T, 1), T)).toBe('future')
  })
  it('виконання %: сьогодні не рахується, доки не відмічено', () => {
    const h = habit('a', { createdAt: addDays(T, -3) }); const s = mk([h])
    done(s, 'a', 3, 2)                                           // 1 — пропуск
    expect(habitRatio(s, h, h.createdAt, T, T)).toEqual({ done: 2, expected: 3 })
    done(s, 'a', 0)
    expect(pct(habitRatio(s, h, h.createdAt, T, T))).toBe(75)
  })
  it('«N на тиждень»: виконання відносно N/7 на день, не більше 100%', () => {
    const h = habit('w', { schedule: { type: 'perWeek', n: 7 }, createdAt: addDays(T, -6) }); const s = mk([h])
    done(s, 'w', 6, 5, 4, 3, 2, 1, 0)
    expect(pct(habitRatio(s, h, h.createdAt, T, T))).toBe(100)
  })
})

describe('R-20 Коротко', () => {
  it('у стріку / зроблено сьогодні / під загрозою', () => {
    const a = habit('a'), b = habit('b'), c = habit('c')
    const s = mk([a, b, c])
    done(s, 'a', 0, 1, 2)   // у стріку, сьогодні зроблено
    done(s, 'b', 2, 3)      // вчора пропуск → під загрозою
    expect(glance(s, T)).toEqual({ onStreak: 2, litToday: 1, todayTotal: 3, atRisk: 1, total: 3 })
  })
})

describe('R-21 Підсумок року', () => {
  it('відмітки, активні дні, топ-справа, повернення, «ще ні» без історії', () => {
    const a = habit('a', { createdAt: '2026-11-20' }), b = habit('b', { createdAt: '2026-11-20' })
    const s = mk([a, b])
    done(s, 'a', 4, 3, 1, 0); done(s, 'b', 4)
    const y = yearReview(s, 2026, T)
    expect(y.checkIns).toBe(5)
    expect(y.activeDays).toBe(4)
    expect(y.topHabit?.habit.id).toBe('a')
    expect(y.months[10].checkIns).toBe(5)
    expect(y.mostComebacks).toMatchObject({ n: 1 })          // a: пропуск 22-го → 23-го повернувся
    expect(y.bestMonth).toBeNull()                            // ще немає двох повних місяців
    expect(y.perWeek).toBeNull()                              // історії менше тижня
    expect(comebacks(s, b, '2026-01-01', T, T)).toBe(0)
  })
  it('найкращий і найтихіший місяць — лише із завершених, від двох', () => {
    const a = habit('a', { createdAt: '2026-09-01' }); const s = mk([a])
    for (let d = 1; d <= 30; d++) { const k = `2026-09-${String(d).padStart(2, '0')}`; s.days[k] = { entries: { a: { done: true } } } }
    for (let d = 1; d <= 31; d += 3) { const k = `2026-10-${String(d).padStart(2, '0')}`; s.days[k] = { entries: { a: { done: true } } } }
    const y = yearReview(s, 2026, T)
    expect(y.bestMonth?.month).toBe(8)
    expect(y.quietestMonth?.month).toBe(9)
    expect(y.perWeek).not.toBeNull()
  })
  it('найбільший прогрес: останні 30 днів проти попередніх', () => {
    const a = habit('a', { createdAt: '2026-09-01' }); const s = mk([a])
    for (let i = 0; i < 30; i++) done(s, 'a', i)           // останні 30 — 100%
    for (let i = 30; i < 60; i += 3) done(s, 'a', i)       // попередні — ~33%
    expect(yearReview(s, 2026, T).mostImproved?.diff).toBeGreaterThan(50)
  })
})
