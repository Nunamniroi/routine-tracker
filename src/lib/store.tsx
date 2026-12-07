import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { get, set } from 'idb-keyval'
import type { Abstain, Entry, Habit, Pause, Settings, State } from './types'
import { dayKey } from './date'
import { DEMO, DEMO_DAY_KEY, makeDemoState } from './demo'

export const KEY = DEMO ? 'routine-tracker-demo-v1' : 'routine-tracker-state-v1' // демо — окреме сховище

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const defaultSettings: Settings = {
  dayStartHour: 4,
  remindMorning: { on: true, time: '09:00' },
  remindEvening: { on: true, time: '21:00' },
}

export function emptyState(): State {
  return { version: 1, habits: [], abstains: [], days: {}, pauses: [], settings: defaultSettings, onboarded: false }
}

/** Нейтральний приклад для першого запуску */
export function presetHabits(today: string): Habit[] {
  const mk = (name: string, routine: Habit['routine'], kind: Habit['kind'], extra: Partial<Habit> = {}): Habit => ({
    id: uid(), name, routine, kind, schedule: { type: 'daily' }, createdAt: today, order: 0, ...extra,
  })
  const list: Habit[] = [
    mk('Склянка води', 'morning', 'check'),
    mk('Зарядка', 'morning', 'time', { timerMode: 'both', goal: 600 }),
    mk('Прогулянка', 'evening', 'number', { unit: 'км' }),
    mk('Читання', 'evening', 'time', { timerMode: 'both', goal: 900 }),
  ]
  list.forEach((h, i) => (h.order = i))
  return list
}

interface Store {
  state: State
  loaded: boolean
  loadError: boolean // не вдалося прочитати збережені дані — нічого не пишемо, показуємо екран помилки
  saveError: boolean // останнє збереження не вдалося ні в IndexedDB, ні в localStorage
  retryLoad: () => void
  retrySave: () => void
  now: number
  today: string
  update: (fn: (s: State) => void) => void
  setEntry: (key: string, habitId: string, entry: Entry | null) => void
  setNote: (key: string, habitId: string, note: string) => void
  upsertHabit: (h: Habit) => void
  upsertAbstain: (a: Abstain) => void
  addPause: (p: Omit<Pause, 'id'>) => void
  replaceState: (s: State) => void
}

const Ctx = createContext<Store | null>(null)

function clone<T>(x: T): T {
  return typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x))
}

// Перевірка форми резервної копії: дані підмінюються повністю, тож зламане поле
// (days: null, справа без routine…) інакше дає білий екран, який переживає перезапуск.
// Обовʼязкові поля — ті, що є в кожній копії з першої версії; нові поля можуть бути відсутні.
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const isStr = (x: unknown): x is string => typeof x === 'string'
const isKey = (x: unknown) => isStr(x) && /^\d{4}-\d{2}-\d{2}$/.test(x)
const optNum = (x: unknown) => x === undefined || x === null || isNum(x) // null — так JSON записує Infinity/NaN
const optOf = (x: unknown, ok: (v: unknown) => boolean) => x === undefined || ok(x)
const isHabit = (h: unknown) => isObj(h) && isStr(h.id) && isStr(h.name)
  && (h.routine === 'morning' || h.routine === 'evening') && (h.kind === 'check' || h.kind === 'time' || h.kind === 'number')
  && isKey(h.createdAt) && isNum(h.order) && optNum(h.goal) && optOf(h.unit, isStr)
  && optOf(h.breaks, (bs: unknown) => Array.isArray(bs) && bs.every(b => isObj(b) && isKey(b.from) && optOf(b.to, isKey)))
  && isObj(h.schedule) && (h.schedule.type === 'daily'
    || (h.schedule.type === 'weekdays' && Array.isArray(h.schedule.days) && h.schedule.days.every(isNum))
    || (h.schedule.type === 'perWeek' && isNum(h.schedule.n)))
const isDay = (d: unknown) => isObj(d) && isObj(d.entries) && optNum(d.mood) && optOf(d.note, isStr)
  && Object.values(d.entries).every(e => isObj(e) && typeof e.done === 'boolean' && optNum(e.value) && optOf(e.note, isStr))
const isAbstain = (a: unknown) => isObj(a) && isStr(a.id) && isStr(a.name) && isNum(a.startAt) && isNum(a.order)
  && Array.isArray(a.relapses) && a.relapses.every(r => isObj(r) && isNum(r.at) && isNum(r.loggedAt))
const isPause = (p: unknown) => isObj(p) && isStr(p.id) && isKey(p.from) && isKey(p.to) && isStr(p.reason)
const isRemind = (r: unknown) => isObj(r) && typeof r.on === 'boolean' && isStr(r.time)
const isNumMap = (m: unknown) => isObj(m) && Object.values(m).every(isNum)
export function isValidBackup(d: unknown): boolean {
  if (!isObj(d) || d.version !== 1 || !Array.isArray(d.habits) || !d.habits.every(isHabit)) return false
  if (!optOf(d.days, x => isObj(x) && Object.entries(x).every(([k, v]) => isKey(k) && isDay(v)))) return false
  if (!optOf(d.abstains, x => Array.isArray(x) && x.every(isAbstain))) return false
  if (!optOf(d.pauses, x => Array.isArray(x) && x.every(isPause))) return false
  if (!optOf(d.achievements, isNumMap) || !optOf(d.achFrom, isNumMap)) return false
  if (!optOf(d.mandatoryLog, x => Array.isArray(x) && x.every(m => isObj(m) && isKey(m.from) && isStr(m.habitId) && typeof m.on === 'boolean'))) return false
  return optOf(d.settings, s => isObj(s)
    && optOf(s.dayStartHour, h => isNum(h) && Number.isInteger(h) && h >= 0 && h <= 23)
    && optOf(s.remindMorning, isRemind) && optOf(s.remindEvening, isRemind)
    && optOf(s.rules, r => isObj(r) && optOf(r.morningMin, isNum) && optOf(r.eveningMin, isNum)))
}

/** Розбір файлу резервної копії. Кидає помилку, якщо файл не наш або пошкоджений — поточні дані не чіпаються. */
export async function parseBackup(f: File): Promise<State> {
  const data = JSON.parse(await f.text()) as State
  if (!isValidBackup(data)) throw new Error('bad backup')
  const base = emptyState()
  return { ...base, ...data, settings: { ...base.settings, ...data.settings }, onboarded: true }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(emptyState)
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(Date.now())
  const saveTimer = useRef<number | undefined>(undefined)

  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [loadTry, setLoadTry] = useState(0)

  // Читання. Запасна копія в localStorage пишеться лише тоді, коли запис в IndexedDB не вдався,
  // і стирається після вдалого запису — тож якщо вона є, вона новіша за IndexedDB.
  useEffect(() => {
    let alive = true
    const readBackup = (): State | null => { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) as State : null }
    const apply = (v: State) => setState({ ...emptyState(), ...v, settings: { ...defaultSettings, ...v.settings } })
    Promise.resolve()
      .then(() => get(KEY))
      .then(v => {
        if (!alive) return
        let b: State | null = null
        try { b = readBackup() } catch { /* немає доступу до localStorage — лишаємо IndexedDB */ }
        // демо: дані «живі» відносно сьогодні — якщо згенеровано не сьогодні, генеруємо заново
        let demoFresh = false
        if (DEMO) { try { demoFresh = localStorage.getItem(DEMO_DAY_KEY) === dayKey(Date.now(), 4) } catch { /* empty */ } }
        if (DEMO && !demoFresh) { apply(makeDemoState(Date.now())); try { localStorage.setItem(DEMO_DAY_KEY, dayKey(Date.now(), 4)) } catch { /* empty */ } }
        else if (b) apply(b)
        else if (v) apply(v as State)
        setLoadError(false); setLoaded(true)
      })
      .catch(() => {
        if (!alive) return
        try {
          const b = readBackup()
          if (b) { apply(b); setLoadError(false); setLoaded(true); return }
        } catch { /* і запасне сховище недоступне */ }
        setLoadError(true) // не позначаємо loaded — інакше покажеться перший запуск і порожні дані запишуться поверх
      })
    return () => { alive = false }
  }, [loadTry])

  useEffect(() => {
    navigator.storage?.persist?.().catch(() => {})
    const t = window.setInterval(() => setNow(Date.now()), 30000)
    const onVis = () => setNow(Date.now())
    document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis) }
  }, [])

  /** Запис: IndexedDB, якщо не вийшло — localStorage, якщо й так не вийшло — помилка видима користувачу */
  const persist = useCallback((s: State) => {
    Promise.resolve()
      .then(() => set(KEY, s))
      .then(() => { try { localStorage.removeItem(KEY) } catch { /* empty */ } setSaveError(false) })
      .catch(() => {
        try { localStorage.setItem(KEY, JSON.stringify(s)); setSaveError(false) } catch { setSaveError(true) }
      })
  }, [])

  const latest = useRef(state)
  latest.current = state
  useEffect(() => {
    // при згортанні застосунку зберігаємо одразу, без затримки
    const flush = () => {
      if (!loaded) return
      window.clearTimeout(saveTimer.current)
      persist(latest.current)
    }
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush) }
  }, [loaded, persist])

  useEffect(() => {
    if (!loaded) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => persist(state), 150)
  }, [state, loaded, persist])

  const retryLoad = useCallback(() => { setLoadError(false); setLoadTry(n => n + 1) }, [])
  const retrySave = useCallback(() => persist(latest.current), [persist])

  const update = useCallback((fn: (s: State) => void) => {
    setState(prev => {
      const next = clone(prev)
      fn(next)
      return next
    })
  }, [])

  const setEntry = useCallback((key: string, habitId: string, entry: Entry | null) => {
    update(s => {
      s.days[key] ??= { entries: {} }
      const es = s.days[key].entries
      // коментар не губиться, коли відмітку ставлять, знімають чи міняють значення
      const note = entry && 'note' in entry ? entry.note : es[habitId]?.note
      if (entry) { const e: Entry = { ...entry }; if (note) e.note = note; else delete e.note; es[habitId] = e }
      else if (note) es[habitId] = { done: false, note }
      else delete es[habitId]
    })
  }, [update])

  const setNote = useCallback((key: string, habitId: string, note: string) => {
    update(s => {
      s.days[key] ??= { entries: {} }
      const es = s.days[key].entries, p = es[habitId], n = note.trim() ? note : undefined
      if (p) { if (n) p.note = n; else delete p.note; if (!p.done && !p.note && p.value == null) delete es[habitId] }
      else if (n) es[habitId] = { done: false, note: n }
    })
  }, [update])

  const upsertHabit = useCallback((h: Habit) => {
    update(s => {
      const i = s.habits.findIndex(x => x.id === h.id)
      if (i >= 0) s.habits[i] = h
      else s.habits.push({ ...h, order: Math.max(-1, ...s.habits.map(x => x.order)) + 1 })
    })
  }, [update])

  const upsertAbstain = useCallback((a: Abstain) => {
    update(s => {
      const i = s.abstains.findIndex(x => x.id === a.id)
      if (i >= 0) s.abstains[i] = a
      else s.abstains.push({ ...a, order: s.abstains.length })
    })
  }, [update])

  const addPause = useCallback((p: Omit<Pause, 'id'>) => {
    update(s => { s.pauses.push({ ...p, id: uid() }) })
  }, [update])

  const replaceState = useCallback((s: State) => setState(s), [])

  const today = dayKey(now, state.settings.dayStartHour)

  return (
    <Ctx.Provider value={{ state, loaded, loadError, saveError, retryLoad, retrySave, now, today, update, setEntry, setNote, upsertHabit, upsertAbstain, addPause, replaceState }}>
      {children}
    </Ctx.Provider>
  )
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}
