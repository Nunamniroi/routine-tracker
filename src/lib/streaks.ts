import type { Abstain, DayRules, Habit, State } from './types'
import { addDays, cmpKey, weekStart, plural, DAYS, HOURS, MINS } from './date'

// ───────────────────────── базові перевірки ─────────────────────────

export function isPaused(state: State, key: string): boolean {
  return state.pauses.some(p => cmpKey(key, p.from) >= 0 && cmpKey(key, p.to) <= 0)
}

export function isDone(state: State, habitId: string, key: string): boolean {
  return !!state.days[key]?.entries[habitId]?.done
}

export function activeHabits(state: State): Habit[] {
  return state.habits.filter(h => !h.archived).sort((a, b) => a.order - b.order)
}

/** Чи справа на перерві цього дня (архів або перерва, додана вручну) */
export function onBreak(h: Habit, key: string): boolean {
  return !!h.breaks?.some(b => cmpKey(key, b.from) >= 0 && (!b.to || cmpKey(key, b.to) <= 0))
}

/** Чи має справа бути виконана цього дня (для perWeek — будь-який день підходить, але пропуском не вважається).
 *  Дні перерви — не заплановані: не рахуються ні в стрік, ні у %, ні у вимоги дня. */
export function isScheduled(h: Habit, key: string): boolean {
  if (cmpKey(key, h.createdAt) < 0) return false
  if (onBreak(h, key)) return false
  const s = h.schedule
  if (s.type === 'daily') return true
  if (s.type === 'weekdays') {
    const wd = (new Date(key + 'T12:00:00').getDay() + 6) % 7
    return s.days.includes(wd)
  }
  return true
}

// ───────────────────────── стрік справи ─────────────────────────
// Правило: 1 пропущений запланований день стрік не ламає (але й не додає),
// 2 пропущені поспіль — стрік обнуляється. Пауза й дні поза розкладом — пропускаються.

export type HabitStatus = 'done' | 'pending' | 'grace' | 'off'

export interface HabitStreak {
  count: number
  unit: 'days' | 'weeks'
  status: HabitStatus // стан на сьогодні
  record: number
}

const MAX_BACK = 3660

/** Тиждень «N разів», у якому була перерва, — не пропуск (якщо не виконано — просто не рахується) */
function weekHasBreak(h: Habit, wStart: string): boolean {
  for (let i = 0; i < 7; i++) if (onBreak(h, addDays(wStart, i))) return true
  return false
}

function weeksMet(state: State, h: Habit, wStart: string): number {
  let n = 0
  for (let i = 0; i < 7; i++) if (isDone(state, h.id, addDays(wStart, i))) n++
  return n
}

export function habitStreak(state: State, h: Habit, today: string): HabitStreak {
  if (h.schedule.type === 'perWeek') return perWeekStreak(state, h, today)

  // поточний стрік — йдемо назад від сьогодні
  let count = 0
  let misses = 0
  let lastScheduledBeforeTodayMissed = false
  let seenBeforeToday = false
  for (let i = 0; i < MAX_BACK; i++) {
    const key = addDays(today, -i)
    if (cmpKey(key, h.createdAt) < 0) break
    if (!isScheduled(h, key) || (isPaused(state, key) && !isDone(state, h.id, key))) continue
    if (isDone(state, h.id, key)) {
      count++
      misses = 0
      if (i > 0 && !seenBeforeToday) seenBeforeToday = true
    } else {
      if (i === 0) continue // сьогодні ще не вечір
      if (!seenBeforeToday) {
        seenBeforeToday = true
        lastScheduledBeforeTodayMissed = true
      }
      misses++
      if (misses >= 2) break
    }
  }

  const todayDone = isDone(state, h.id, today)
  let status: HabitStatus
  if (!isScheduled(h, today) || isPaused(state, today)) status = todayDone ? 'done' : 'off'
  else if (todayDone) status = 'done'
  else if (lastScheduledBeforeTodayMissed && count > 0) status = 'grace'
  else status = 'pending'

  return { count, unit: 'days', status, record: Math.max(count, habitRecord(state, h, today)) }
}

function habitRecord(state: State, h: Habit, today: string): number {
  let best = 0
  let run = 0
  let misses = 0
  for (let key = h.createdAt; cmpKey(key, today) <= 0; key = addDays(key, 1)) {
    if (!isScheduled(h, key) || (isPaused(state, key) && !isDone(state, h.id, key))) continue
    if (isDone(state, h.id, key)) {
      run++
      misses = 0
      best = Math.max(best, run)
    } else if (key !== today) {
      misses++
      if (misses >= 2) run = 0
    }
  }
  return best
}

function perWeekStreak(state: State, h: Habit, today: string): HabitStreak {
  const n = h.schedule.type === 'perWeek' ? h.schedule.n : 1
  const firstWeek = weekStart(h.createdAt)
  const curWeek = weekStart(today)
  // поточна серія тижнів (з тією ж пощадою: 1 провалений тиждень можна, 2 поспіль — ні)
  let count = 0
  let misses = 0
  for (let w = curWeek; cmpKey(w, firstWeek) >= 0; w = addDays(w, -7)) {
    const met = weeksMet(state, h, w) >= n
    if (met) {
      count++
      misses = 0
    } else if (weekHasBreak(h, w)) {
      continue
    } else if (w !== curWeek) {
      misses++
      if (misses >= 2) break
    }
  }
  // рекорд
  let best = 0
  let run = 0
  let m = 0
  for (let w = firstWeek; cmpKey(w, curWeek) <= 0; w = addDays(w, 7)) {
    if (weeksMet(state, h, w) >= n) {
      run++
      m = 0
      best = Math.max(best, run)
    } else if (weekHasBreak(h, w)) {
      continue
    } else if (w !== curWeek) {
      m++
      if (m >= 2) run = 0
    }
  }
  const status: HabitStatus = isDone(state, h.id, today) ? 'done' : weeksMet(state, h, curWeek) >= n ? 'off' : 'pending'
  return { count, unit: 'weeks', status, record: Math.max(best, count) }
}

/** Стан справи за останні N днів для «крапочок»: done | grace (1-й пропуск) | miss (2-й поспіль) | off | today */
export type Dot = 'done' | 'grace' | 'miss' | 'off' | 'today' | 'break'
export function habitDots(state: State, h: Habit, today: string, n = 14): Dot[] {
  const start = addDays(today, -(n - 1))
  // рахуємо послідовні пропуски, починаючи трохи раніше, щоб правильно визначити перший пропуск
  let misses = 0
  const out: Dot[] = []
  for (let key = addDays(start, -14); cmpKey(key, today) <= 0; key = addDays(key, 1)) {
    let dot: Dot
    if (onBreak(h, key) && !isDone(state, h.id, key)) {
      dot = 'break' // перерва справи — не пропуск і не «поза розкладом»
    } else if (isPaused(state, key) && isDone(state, h.id, key) && isScheduled(h, key) && h.schedule.type !== 'perWeek') {
      misses = 0
      dot = 'done' // виконав на паузі — зараховується
    } else if (isPaused(state, key) || !isScheduled(h, key) || h.schedule.type === 'perWeek') {
      dot = isDone(state, h.id, key) ? 'done' : 'off'
    } else if (isDone(state, h.id, key)) {
      misses = 0
      dot = 'done'
    } else if (key === today) {
      dot = 'today'
    } else {
      misses++
      dot = misses >= 2 ? 'miss' : 'grace'
    }
    if (cmpKey(key, start) >= 0) out.push(dot)
  }
  return out
}

// ───────────────────────── загальний стрік (день) ─────────────────────────
// Повний день: хоча б 1 ранкова І хоча б 1 вечірня справа → +1.
// Неповний (лише ранок або лише вечір): пощада — не додає й не ламає; 2 неповні поспіль → 0.
// Порожній день → 0. Пауза — пропускається.

export type DayStatus = 'full' | 'partial' | 'empty' | 'paused' | 'rest' | 'today' | 'future' | 'before'

export interface DayParts {
  morning: boolean
  evening: boolean
  morningDone: number
  morningTotal: number
  eveningDone: number
  eveningTotal: number
}

export function dayParts(state: State, key: string): DayParts {
  const hs = state.habits.filter(h => cmpKey(key, h.createdAt) >= 0 && (!h.archived || isAnyDone(state, h.id, key)))
  const res: DayParts = { morning: false, evening: false, morningDone: 0, morningTotal: 0, eveningDone: 0, eveningTotal: 0 }
  let morningExists = false
  let eveningExists = false
  for (const h of hs) {
    const done = isDone(state, h.id, key)
    // «N разів на тиждень» не вимагається щодня — у вимоги дня не входить, але відмітка зараховується
    const sched = isScheduled(h, key) && !h.archived && h.schedule.type !== 'perWeek'
    if (h.routine === 'morning') {
      if (sched) { res.morningTotal++; morningExists = true }
      if (done) { res.morningDone++; res.morning = true }
    } else {
      if (sched) { res.eveningTotal++; eveningExists = true }
      if (done) { res.eveningDone++; res.evening = true }
    }
  }
  // якщо в рутині цього дня нічого не заплановано — ця частина вважається виконаною
  if (!morningExists && !res.morning) res.morning = true
  if (!eveningExists && !res.evening) res.evening = true
  return res
}

function isAnyDone(state: State, id: string, key: string) {
  return isDone(state, id, key)
}

export function firstDay(state: State): string | null {
  const keys = state.habits.map(h => h.createdAt).sort()
  return keys[0] ?? null
}

export const DEFAULT_RULES: DayRules = { morningMin: 1, eveningMin: 1, totalMin: 1, grace: true }
export function rulesOf(state: State): DayRules { return { ...DEFAULT_RULES, ...state.settings.rules } }

export interface PrioNeed { routine: 'morning' | 'evening'; need: number; names: string[] } // скільки ще пріоритетних треба і з яких
export interface RoutineGoal { req: number; done: number; prReq: number; prDone: number } // для підпису над рутиною
export interface DayNeed { morning: number; evening: number; total: number; prio: PrioNeed[]; goal: Record<'morning' | 'evening', RoutineGoal> }

// ───────────────────────── обовʼязкові справи ─────────────────────────
// Правило рутини: «мінімум N справ»; мінімум набирається спершу з пріоритетних.
// N=3 і 2 пріоритетні → обидві + 1 будь-яка; N=1 і 2 пріоритетні → одна з них.
// Обовʼязковість зберігається з датою — зміна не перераховує минулі дні.

export function isMandatory(state: State, h: Habit, key: string): boolean {
  if (h.schedule.type === 'perWeek') return false
  let on = false
  for (const e of state.mandatoryLog ?? []) if (e.habitId === h.id && cmpKey(e.from, key) <= 0) on = e.on
  return on
}

/** Позначити справу обовʼязковою (або зняти) з дня from */
export function setMandatory(state: State, habitId: string, on: boolean, from: string) {
  const log = (state.mandatoryLog ?? []).filter(e => !(e.habitId === habitId && cmpKey(e.from, from) >= 0))
  let cur = false
  for (const e of log) if (e.habitId === habitId) cur = e.on
  if (cur !== on) log.push({ from, habitId, on })
  state.mandatoryLog = log
}

/** Скільки справ ще бракує до повного дня (з урахуванням того, що заплановано) */
export function dayNeed(state: State, key: string): DayNeed {
  const r = rulesOf(state)
  const hs = state.habits.filter(h => cmpKey(key, h.createdAt) >= 0 && (!h.archived || isDone(state, h.id, key)))
  const part = (routine: 'morning' | 'evening', min: number) => {
    let prSched = 0, prDone = 0, optSched = 0, optDone = 0
    const names: string[] = []
    for (const h of hs) {
      if (h.routine !== routine) continue
      const done = isDone(state, h.id, key)
      const sched = isScheduled(h, key) && !h.archived && h.schedule.type !== 'perWeek'
      if (sched && isMandatory(state, h, key)) { prSched++; if (done) prDone++; else names.push(h.name) }
      else { if (sched) optSched++; if (done) optDone++ }
    }
    const req = Math.min(min, prSched + optSched)   // скільки справ треба в цій рутині
    const prReq = Math.min(req, prSched)             // мінімум набирається спершу з пріоритетних
    const prNeed = Math.max(0, prReq - prDone)
    const done = prDone + optDone
    const need = prNeed + Math.max(0, req - done - prNeed)
    return { need, prio: { routine, need: prNeed, names }, goal: { req, done, prReq, prDone: Math.min(prDone, prReq) } }
  }
  const m = part('morning', r.morningMin)
  const e = part('evening', r.eveningMin)
  return { morning: m.need, evening: e.need, total: m.need + e.need, prio: [m.prio, e.prio].filter(x => x.need > 0), goal: { morning: m.goal, evening: e.goal } }
}

export function dayStatus(state: State, key: string, today: string): DayStatus {
  const first = firstDay(state)
  if (!first || cmpKey(key, first) < 0) return 'before'
  if (cmpKey(key, today) > 0) return 'future'
  // пауза не може зашкодити, але може додати: повний день зараховується, решта — не рахується
  if (isPaused(state, key)) return dayStatusRaw(state, key, today) === 'full' ? 'full' : 'paused'
  return dayStatusRaw(state, key, today)
}

function dayStatusRaw(state: State, key: string, today: string): DayStatus {
  const p = dayParts(state, key)
  const anyDone = p.morningDone + p.eveningDone > 0
  const nothingNeeded = dayNeed(state, key).total === 0
  if (anyDone && nothingNeeded) return 'full'
  if (key === today) return 'today'
  if (!anyDone && p.morningTotal + p.eveningTotal === 0) return 'rest' // нічого не заплановано — день не рахується
  // мінімум 0 в обох рутинах («не обовʼязкова для вогника»): день без відміток — як вихідний, серію не рве
  if (!anyDone && nothingNeeded) return 'rest'
  if (anyDone) return 'partial'
  return 'empty'
}

export interface GlobalStreak {
  count: number
  record: number
  todayFull: boolean
  graceWarning: boolean // вчора був неповний день: сьогодні треба повний, інакше обнулиться
  prevPartial: boolean // останній день перед сьогодні був неповним (незалежно від сьогоднішнього)
  graces: number // неповних днів у поточній серії
}

export function globalStreak(state: State, today: string): GlobalStreak {
  const first = firstDay(state)
  if (!first) return { count: 0, record: 0, todayFull: false, graceWarning: false, prevPartial: false, graces: 0 }
  let count = 0
  let partials = 0
  let graces = 0
  let lastNonPausedBeforeToday: DayStatus | null = null
  for (let i = 0; i < MAX_BACK; i++) {
    const key = addDays(today, -i)
    if (cmpKey(key, first) < 0) break
    const st = dayStatus(state, key, today)
    if (st === 'paused' || st === 'rest') continue
    if (i > 0 && lastNonPausedBeforeToday === null) lastNonPausedBeforeToday = st
    if (st === 'today') continue
    if (st === 'full') { count++; partials = 0; continue }
    if (st === 'partial') {
      partials++
      // QA №10: другий неповний поспіль рве серію — попередній неповний уже не в ній
      if (partials >= 2 || !rulesOf(state).grace) { if (partials >= 2) graces--; break }
      graces++
      continue
    }
    break // empty
  }
  const todayFull = dayStatus(state, today, today) === 'full'
  const graceWarning = !todayFull && lastNonPausedBeforeToday === 'partial' && count > 0
  const prevPartial = lastNonPausedBeforeToday === 'partial' && (count > 0 || todayFull)
  return { count, record: Math.max(count, globalRecord(state, today)), todayFull, graceWarning, prevPartial, graces }
}

function globalRecord(state: State, today: string): number {
  const first = firstDay(state)
  if (!first) return 0
  let best = 0
  let run = 0
  let partials = 0
  for (let key = first; cmpKey(key, today) <= 0; key = addDays(key, 1)) {
    const st = dayStatus(state, key, today)
    if (st === 'paused' || st === 'rest' || st === 'today') continue
    if (st === 'full') { run++; partials = 0; best = Math.max(best, run) }
    else if (st === 'partial') { partials++; if (partials >= 2 || !rulesOf(state).grace) { run = 0; partials = 0 } }
    else { run = 0; partials = 0 }
  }
  return best
}

// ───────────────────────── «Не роблю» ─────────────────────────

export interface AbstainStats {
  currentMs: number
  recordMs: number
  /** поточна серія побила попередній рекорд, і той рекорд був хоча б добу (щоб не святкувати «рекорд» у 5 хвилин) */
  isRecord: boolean
  /** найдовша завершена серія (до зриву) */
  prevBestMs: number
  relapsesThisMonth: number
  relapsesPrevMonth: number
  avgSeriesMs: number | null
  lastStart: number
}

export function abstainStats(a: Abstain, now: number): AbstainStats {
  const rel = [...a.relapses].map(r => r.at).filter(t => t >= a.startAt && t <= now).sort((x, y) => x - y)
  const bounds = [a.startAt, ...rel]
  const series: number[] = []
  for (let i = 1; i < bounds.length; i++) series.push(bounds[i] - bounds[i - 1])
  const lastStart = bounds[bounds.length - 1]
  const currentMs = Math.max(0, now - lastStart)
  const recordMs = Math.max(currentMs, ...series, 0)
  const prevBest = Math.max(0, ...series)
  const d = new Date(now)
  const mStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  const pStart = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime()
  return {
    currentMs,
    recordMs,
    isRecord: rel.length > 0 && currentMs >= prevBest && prevBest >= 86400000,
    prevBestMs: prevBest,
    relapsesThisMonth: rel.filter(t => t >= mStart).length,
    relapsesPrevMonth: rel.filter(t => t >= pStart && t < mStart).length,
    avgSeriesMs: series.length ? series.reduce((s, x) => s + x, 0) / series.length : null,
    lastStart,
  }
}

/** Чисті дні за останні `span` календарних днів, сьогодні включно (як у календарі звички: день без зриву = чистий).
 *  Після зриву не обнуляються — один зрив забирає один день. Дні до початку звички не рахуються. */
export function cleanDays(a: Abstain, now: number, span = 30): { clean: number; total: number } {
  const key = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` }
  const bad = new Set(a.relapses.filter(r => r.at <= now).map(r => key(r.at)))
  const start = new Date(a.startAt); start.setHours(0, 0, 0, 0)
  const d = new Date(now); d.setHours(0, 0, 0, 0)
  let clean = 0, total = 0
  for (; total < span && d >= start; d.setDate(d.getDate() - 1)) { total++; if (!bad.has(key(d))) clean++ }
  return { clean, total }
}

/** Тривалість одним числом: «12 днів» / «5 годин» / «3 хвилини» */
export function spanShort(ms: number, _compact = false): string {
  const m = Math.floor(Math.max(0, ms) / 60000)
  const d = Math.floor(m / 1440)
  if (d >= 1) return `${d} ${plural(d, DAYS)}`
  if (m >= 60) { const h = Math.floor(m / 60); return `${h} ${plural(h, HOURS)}` }
  return `${m} ${plural(m, MINS)}`
}

export function fmtSpan(ms: number): { days: number; hours: number } {
  const h = Math.floor(ms / 3600000)
  return { days: Math.floor(h / 24), hours: h % 24 }
}

// ───────────────────────── Самопочуття ─────────────────────────

export interface MoodEffect {
  habit: Habit
  withAvg: number
  withoutAvg: number
  diff: number
  nWith: number
  nWithout: number
}

export function moodEffects(state: State, today: string, minEach = 3): MoodEffect[] {
  const out: MoodEffect[] = []
  for (const h of activeHabits(state)) {
    const w: number[] = []
    const wo: number[] = []
    for (const [key, log] of Object.entries(state.days)) {
      if (!log.mood || cmpKey(key, today) > 0 || cmpKey(key, h.createdAt) < 0) continue
      if (isPaused(state, key)) continue
      if (log.entries[h.id]?.done) w.push(log.mood)
      else if (isScheduled(h, key)) wo.push(log.mood)
    }
    if (w.length >= minEach && wo.length >= minEach) {
      const a = w.reduce((s, x) => s + x, 0) / w.length
      const b = wo.reduce((s, x) => s + x, 0) / wo.length
      out.push({ habit: h, withAvg: a, withoutAvg: b, diff: a - b, nWith: w.length, nWithout: wo.length })
    }
  }
  return out.sort((x, y) => y.diff - x.diff)
}

/** Найкраще значення (для 'time' / 'number') за весь час */
export function bestValue(state: State, habitId: string): number | null {
  let best: number | null = null
  for (const log of Object.values(state.days)) {
    const v = log.entries[habitId]?.value
    if (typeof v === 'number' && (best === null || v > best)) best = v
  }
  return best
}

export function valuesSeries(state: State, habitId: string, today: string, n: number): (number | null)[] {
  const out: (number | null)[] = []
  for (let i = n - 1; i >= 0; i--) {
    const key = addDays(today, -i)
    const e = state.days[key]?.entries[habitId]
    out.push(e?.done ? e.value ?? null : null)
  }
  return out
}
