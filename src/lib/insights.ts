// Статистика по справах: стан дня справи, послідовність (%), «коротко», підсумок року.
import type { Habit, State } from './types'
import { activeHabits, habitStreak, isDone, isPaused, isScheduled, onBreak } from './streaks'
import { addDays, cmpKey, fmtKey } from './date'

/** Стан справи в конкретний день (для календаря справи) */
export type HabitDay = 'done' | 'missed' | 'open' | 'off' | 'paused' | 'break' | 'before' | 'future'

export function habitDay(state: State, h: Habit, key: string, today: string): HabitDay {
  if (cmpKey(key, today) > 0) return 'future'
  if (cmpKey(key, h.createdAt) < 0) return isDone(state, h.id, key) ? 'done' : 'before'
  if (isDone(state, h.id, key)) return 'done'
  if (isPaused(state, key)) return 'paused'
  if (onBreak(h, key)) return 'break'
  if (h.schedule.type === 'perWeek' || !isScheduled(h, key)) return 'off'
  if (key === today) return 'open'
  return 'missed'
}

export interface Ratio { done: number; expected: number }
export const pct = (r: Ratio) => (r.expected > 0 ? Math.round((Math.min(r.done, r.expected) / r.expected) * 100) : null)

/**
 * Послідовність справи за період [from, to] (включно), обрізано сьогоднішнім днем.
 * Звичайні справи: виконані заплановані дні / заплановані дні. Сьогодні рахується, лише якщо вже виконано.
 * «N на тиждень»: виконання / (N × днів/7), не більше 100%.
 */
export function habitRatio(state: State, h: Habit, from: string, to: string, today: string): Ratio {
  const end = cmpKey(to, today) < 0 ? to : today
  const start = cmpKey(from, h.createdAt) > 0 ? from : h.createdAt
  let done = 0
  let expected = 0
  if (h.schedule.type === 'perWeek') {
    let days = 0
    let n = 0
    for (let k = start; cmpKey(k, end) <= 0; k = addDays(k, 1)) {
      const d = isDone(state, h.id, k)
      if ((isPaused(state, k) && !d) || onBreak(h, k)) continue
      if (d) n++
      if (k !== today || d) days++
    }
    expected = (h.schedule.n * days) / 7
    return { done: Math.min(n, expected), expected }
  }
  for (let k = start; cmpKey(k, end) <= 0; k = addDays(k, 1)) {
    const st = habitDay(state, h, k, today)
    if (st === 'done' && isScheduled(h, k)) { done++; expected++ } // і на паузі: виконав — зараховано
    else if (st === 'missed') expected++
  }
  return { done, expected }
}

export function sumRatio(rs: Ratio[]): Ratio {
  return rs.reduce((a, r) => ({ done: a.done + r.done, expected: a.expected + r.expected }), { done: 0, expected: 0 })
}

/** Серед активних справ: скільки зараз у стріку, скільки зроблено сьогодні, скільки під загрозою */
export interface Glance { onStreak: number; litToday: number; todayTotal: number; atRisk: number; total: number }
export function glance(state: State, today: string): Glance {
  const hs = activeHabits(state).filter(h => cmpKey(h.createdAt, today) <= 0)
  let onStreak = 0, litToday = 0, todayTotal = 0, atRisk = 0
  for (const h of hs) {
    const st = habitStreak(state, h, today)
    if (st.count > 0) onStreak++
    if (st.status === 'grace') atRisk++
    const d = isDone(state, h.id, today)
    if (d || (isScheduled(h, today) && !isPaused(state, today))) { todayTotal++; if (d) litToday++ }
  }
  return { onStreak, litToday, todayTotal, atRisk, total: hs.length }
}

/** Скільки разів справа поверталась: виконаний запланований день після пропущеного(их) */
export function comebacks(state: State, h: Habit, from: string, to: string, today: string): number {
  let n = 0
  let missed = false
  const start = cmpKey(from, h.createdAt) > 0 ? from : h.createdAt
  for (let k = start; cmpKey(k, to) <= 0 && cmpKey(k, today) <= 0; k = addDays(k, 1)) {
    const st = habitDay(state, h, k, today)
    if (st === 'missed') missed = true
    else if (st === 'done' && isScheduled(h, k)) { if (missed) n++; missed = false }
  }
  return n
}

export interface MonthStat { month: number; checkIns: number; ratio: Ratio; complete: boolean }
export interface YearReview {
  year: number
  consistency: number | null
  checkIns: number
  activeDays: number
  months: MonthStat[]
  topHabit: { habit: Habit; n: number } | null
  longestStreak: { habit: Habit; n: number; unit: 'days' | 'weeks' } | null
  bestMonth: MonthStat | null
  quietestMonth: MonthStat | null
  perWeek: number | null
  mostImproved: { habit: Habit; diff: number } | null
  mostComebacks: { habit: Habit; n: number } | null
}

const keyOf = (y: number, m: number, d: number) => fmtKey(new Date(y, m, d, 12))

export function yearReview(state: State, year: number, today: string): YearReview {
  const hs = activeHabits(state).filter(h => cmpKey(h.createdAt, today) <= 0)
  const from = keyOf(year, 0, 1)
  const yEnd = keyOf(year, 11, 31)
  const to = cmpKey(yEnd, today) < 0 ? yEnd : today
  const known = new Set(state.habits.map(h => h.id))

  // відмітки й активні дні
  const months: MonthStat[] = Array.from({ length: 12 }, (_, m) => ({ month: m, checkIns: 0, ratio: { done: 0, expected: 0 }, complete: false }))
  const perHabit: Record<string, number> = {}
  let checkIns = 0, activeDays = 0
  let firstActive: string | null = null
  for (const [k, log] of Object.entries(state.days)) {
    if (cmpKey(k, from) < 0 || cmpKey(k, to) > 0) continue
    let n = 0
    for (const [id, e] of Object.entries(log.entries)) if (e.done && known.has(id)) { n++; perHabit[id] = (perHabit[id] ?? 0) + 1 }
    if (!n) continue
    checkIns += n; activeDays++
    months[Number(k.slice(5, 7)) - 1].checkIns += n
    if (!firstActive || cmpKey(k, firstActive) < 0) firstActive = k
  }

  // послідовність за рік і по місяцях
  const total = sumRatio(hs.map(h => habitRatio(state, h, from, to, today)))
  for (const ms of months) {
    const mFrom = keyOf(year, ms.month, 1)
    const mTo = keyOf(year, ms.month + 1, 0)
    if (cmpKey(mFrom, to) > 0) continue
    ms.ratio = sumRatio(hs.map(h => habitRatio(state, h, mFrom, mTo, today)))
    ms.complete = cmpKey(mTo, today) < 0
  }
  const full = months.filter(m => m.complete && m.ratio.expected >= 7)
  const byPct = (m: MonthStat) => pct(m.ratio) ?? 0
  const bestMonth = full.length >= 2 ? full.reduce((a, b) => (byPct(b) > byPct(a) ? b : a)) : null
  const quietestMonth = full.length >= 2 ? full.reduce((a, b) => (byPct(b) < byPct(a) ? b : a)) : null

  // топ-справа, найдовший стрік
  let topHabit: YearReview['topHabit'] = null
  let longestStreak: YearReview['longestStreak'] = null
  for (const h of hs) {
    const n = perHabit[h.id] ?? 0
    if (n > 0 && (!topHabit || n > topHabit.n)) topHabit = { habit: h, n }
    const st = habitStreak(state, h, today)
    const w = st.unit === 'weeks' ? st.record * 7 : st.record
    if (st.record > 0 && (!longestStreak || w > (longestStreak.unit === 'weeks' ? longestStreak.n * 7 : longestStreak.n)))
      longestStreak = { habit: h, n: st.record, unit: st.unit }
  }

  // відміток на тиждень — коли є хоча б тиждень історії
  let perWeek: number | null = null
  if (firstActive) {
    const span = Math.round((new Date(to + 'T12:00:00').getTime() - new Date(firstActive + 'T12:00:00').getTime()) / 86400000) + 1
    if (span >= 7) perWeek = Math.round((checkIns / span) * 7 * 10) / 10
  }

  // найбільший прогрес: останні 30 днів проти попередніх 30
  let mostImproved: YearReview['mostImproved'] = null
  const a1 = addDays(today, -29), a0 = addDays(today, -59), b0 = addDays(today, -30)
  for (const h of hs) {
    if (cmpKey(h.createdAt, a0) > 0) continue
    const now = habitRatio(state, h, a1, today, today)
    const before = habitRatio(state, h, a0, b0, today)
    if (now.expected < 5 || before.expected < 5) continue
    const diff = (pct(now) ?? 0) - (pct(before) ?? 0)
    if (diff > 0 && (!mostImproved || diff > mostImproved.diff)) mostImproved = { habit: h, diff }
  }

  let mostComebacks: YearReview['mostComebacks'] = null
  for (const h of hs) {
    const n = comebacks(state, h, from, to, today)
    if (n > 0 && (!mostComebacks || n > mostComebacks.n)) mostComebacks = { habit: h, n }
  }

  return { year, consistency: pct(total), checkIns, activeDays, months, topHabit, longestStreak, bestMonth, quietestMonth, perWeek, mostImproved, mostComebacks }
}
