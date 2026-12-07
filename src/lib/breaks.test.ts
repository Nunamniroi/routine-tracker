// Перерви окремої справи (архів чи вручну): дні не рахуються ні в плюс, ні в мінус (запит 7 грудня)
import { describe, expect, it } from 'vitest'
import type { Habit, State } from './types'
import { dayStatus, habitDots, habitStreak, onBreak } from './streaks'
import { habitDay, habitRatio } from './insights'
import { addDays } from './date'

const T = '2026-11-24'
const habit = (id: string, routine: 'morning' | 'evening', extra: Partial<Habit> = {}): Habit =>
  ({ id, name: id, routine, kind: 'check', schedule: { type: 'daily' }, createdAt: '2026-11-01', order: 0, ...extra })
const mk = (habits: Habit[]): State => ({
  version: 1, habits, abstains: [], days: {}, pauses: [], onboarded: true,
  settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } },
})
const done = (s: State, id: string, ...offsets: number[]) => {
  for (const o of offsets) { const k = addDays(T, -o); s.days[k] ??= { entries: {} }; s.days[k].entries[id] = { done: true } }
}

describe('перерва справи', () => {
  // зроблено 0–2 дні тому і 9–12; 3–8 — перерва (6 днів поспіль без відміток)
  const brk = { from: addDays(T, -8), to: addDays(T, -3) }
  it('без перерви стрік зламано, з перервою — тягнеться через неї', () => {
    const a = habit('a', 'morning'); const s = mk([a]); done(s, 'a', 0, 1, 2, 9, 10, 11, 12)
    expect(habitStreak(s, a, T).count).toBe(3)
    const b = { ...a, breaks: [brk] }; s.habits = [b]
    expect(habitStreak(s, b, T).count).toBe(7)
  })
  it('у календарі — «перерва», не «пропуск»; у % не рахується', () => {
    const a = habit('a', 'morning', { breaks: [brk] }); const s = mk([a]); done(s, 'a', 0, 1, 2)
    expect(habitDay(s, a, addDays(T, -5), T)).toBe('break')
    expect(habitDay(s, a, addDays(T, -9), T)).toBe('missed')
    // 01.11…24.11 = 24 дні, із них 6 перерви → 18 очікуваних, 3 зроблено
    expect(habitRatio(s, a, a.createdAt, T, T)).toEqual({ done: 3, expected: 18 })
  })
  it('незакрита перерва (справа в архіві) триває до сьогодні', () => {
    const a = habit('a', 'morning', { breaks: [{ from: addDays(T, -2) }] })
    expect(onBreak(a, T)).toBe(true); expect(onBreak(a, addDays(T, -3))).toBe(false)
  })
  it('день, коли пріоритетна справа на перерві, не стає неповним', () => {
    const m = habit('m', 'morning', { breaks: [brk] }), m2 = habit('m2', 'morning'), e = habit('e', 'evening')
    const s = mk([m, m2, e]); s.settings.rules = { morningMin: 1, eveningMin: 1, totalMin: 0, grace: true }
    s.mandatoryLog = [{ from: '2026-11-01', habitId: 'm', on: true }]
    const k = addDays(T, -5); done(s, 'm2', 5); done(s, 'e', 5)
    expect(dayStatus(s, k, T)).toBe('full')
    s.habits = [{ ...m, breaks: undefined }, m2, e]
    expect(dayStatus(s, k, T)).not.toBe('full')
  })
  it('«N разів на тиждень»: тиждень з перервою не ламає серію', () => {
    // тижні: 23.11 (поточний), 16.11 і 09.11 — перерва (без неї два провали поспіль обнуляють), 02.11 і 26.10 виконано по 2 рази
    const a = habit('a', 'morning', { createdAt: '2026-10-26', schedule: { type: 'perWeek', n: 2 }, breaks: [{ from: '2026-11-09', to: '2026-11-22' }] })
    const s = mk([a]); for (const k of ['2026-10-27', '2026-10-29', '2026-11-03', '2026-11-05']) { s.days[k] = { entries: { a: { done: true } } } }
    expect(habitStreak(s, a, T).count).toBe(2)
    expect(habitStreak(s, { ...a, breaks: undefined }, T).count).toBe(0)
  })
  it('крапки в статистиці: перерва — окремо, зроблене на перерві — зроблено', () => {
    const a = habit('a', 'morning', { breaks: [{ from: addDays(T, -5), to: addDays(T, -2) }] }); const s = mk([a]); done(s, 'a', 0, 3, 6)
    expect(habitDots(s, a, T, 7)).toEqual(['done', 'break', 'break', 'done', 'break', 'grace', 'done'])
  })
})
