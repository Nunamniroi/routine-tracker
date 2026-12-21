// Пауза (відпустка, хвороба): не може зашкодити, але може додати (запит 21 грудня).
// Виконаний на паузі день іде в стрік; пропуск чи неповний день — не рахується.
import { describe, expect, it } from 'vitest'
import type { Habit, State } from './types'
import { dayStatus, globalStreak, habitDots, habitStreak } from './streaks'
import { habitRatio } from './insights'
import { addDays } from './date'

const T = '2026-12-21'
const habit = (id: string, routine: 'morning' | 'evening'): Habit =>
  ({ id, name: id, routine, kind: 'check', schedule: { type: 'daily' }, createdAt: '2026-12-01', order: 0 })
const mk = (): State => ({
  version: 1, habits: [habit('m', 'morning'), habit('e', 'evening')], abstains: [], days: {}, onboarded: true,
  pauses: [{ id: 'p', from: addDays(T, -5), to: addDays(T, -1), reason: 'Відпустка' }],
  settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' }, rules: { morningMin: 1, eveningMin: 1, totalMin: 0, grace: true } },
})
const mark = (s: State, id: string, ...ago: number[]) => { for (const o of ago) { const k = addDays(T, -o); s.days[k] ??= { entries: {} }; s.days[k].entries[id] = { done: true } } }

describe('пауза: виконаний день зараховується', () => {
  it('повний день на паузі — «full» і +1 до загального стріку', () => {
    const s = mk(); mark(s, 'm', 6, 7, 3, 2); mark(s, 'e', 6, 7, 3, 2)
    expect(dayStatus(s, addDays(T, -3), T)).toBe('full')
    expect(dayStatus(s, addDays(T, -4), T)).toBe('paused') // нічого не зроблено — не рахується
    // 6 і 7 днів тому — повні до паузи; 3 і 2 — повні на паузі; 5, 4, 1 — пауза без відміток
    expect(globalStreak(s, T).count).toBe(4)
  })
  it('без паузи ті самі дні: пропуски 5,4 і 1 обнуляють', () => {
    const s = mk(); s.pauses = []; mark(s, 'm', 6, 7, 3, 2); mark(s, 'e', 6, 7, 3, 2)
    expect(globalStreak(s, T).count).toBe(0)
  })
  it('неповний день на паузі не витрачає пощаду і не рве', () => {
    const s = mk(); mark(s, 'm', 7, 6, 3); mark(s, 'e', 7, 6)
    expect(dayStatus(s, addDays(T, -3), T)).toBe('paused')
    expect(globalStreak(s, T).count).toBe(2)
    expect(globalStreak(s, T).graces).toBe(0)
  })
  it('стрік і % справи: виконана на паузі — рахується, пропуск — ні', () => {
    const s = mk(); mark(s, 'm', 7, 6, 3, 2); const m = s.habits[0]
    expect(habitStreak(s, m, T).count).toBe(4)
    // 01.12…21.12: до паузи 15 днів, з них зроблено 2; на паузі зроблено 2 → 4 з 17
    expect(habitRatio(s, m, m.createdAt, T, T)).toEqual({ done: 4, expected: 17 })
    expect(habitDots(s, m, T, 7)).toEqual(['done', 'off', 'off', 'done', 'done', 'off', 'today'])
  })
})
