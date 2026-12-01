import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { get, set } from 'idb-keyval'
import type { Abstain, Entry, Habit, Pause, Settings, State } from './types'
import { dayKey } from './date'

const KEY = 'routine-tracker-state-v1'

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

export const defaultSettings: Settings = {
  dayStartHour: 4,
  remindMorning: { on: true, time: '09:00' },
  remindEvening: { on: true, time: '21:00' },
}

export function emptyState(): State {
  return { version: 1, habits: [], abstains: [], days: {}, pauses: [], settings: defaultSettings, onboarded: false }
}

/** Рутина Андрія — пропонується на першому запуску */
export function presetHabits(today: string): Habit[] {
  const mk = (name: string, routine: Habit['routine'], kind: Habit['kind'], extra: Partial<Habit> = {}): Habit => ({
    id: uid(), name, routine, kind, schedule: { type: 'daily' }, createdAt: today, order: 0, ...extra,
  })
  const list: Habit[] = [
    mk('Холодний душ', 'morning', 'time', { timerMode: 'both' }),
    mk('Масаж Івата', 'morning', 'check'),
    mk('Стояння на цвяхах', 'morning', 'time', { timerMode: 'both', goal: 420 }),
    mk('Спорт', 'morning', 'check'),
    mk('Кіртан ранковий', 'morning', 'time', { timerMode: 'both' }),
    mk('Медитація ранкова', 'morning', 'time', { timerMode: 'both' }),
    mk('Медитація вечірня', 'evening', 'time', { timerMode: 'both' }),
    mk('Кіртан вечірній', 'evening', 'time', { timerMode: 'both' }),
    mk('Прогулянка', 'evening', 'number', { unit: 'км' }),
    mk('Асани', 'evening', 'time', { timerMode: 'both' }),
    mk('Лежання на голках', 'evening', 'time', { timerMode: 'both' }),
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
  upsertHabit: (h: Habit) => void
  upsertAbstain: (a: Abstain) => void
  addPause: (p: Omit<Pause, 'id'>) => void
  replaceState: (s: State) => void
}

const Ctx = createContext<Store | null>(null)

function clone<T>(x: T): T {
  return typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x))
}

/** Розбір файлу резервної копії. Кидає помилку, якщо файл не наш. */
export async function parseBackup(f: File): Promise<State> {
  const data = JSON.parse(await f.text()) as State
  if (!data || data.version !== 1 || !Array.isArray(data.habits)) throw new Error('bad backup')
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
        if (b) apply(b)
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
      if (entry) s.days[key].entries[habitId] = entry
      else delete s.days[key].entries[habitId]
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
    <Ctx.Provider value={{ state, loaded, loadError, saveError, retryLoad, retrySave, now, today, update, setEntry, upsertHabit, upsertAbstain, addPause, replaceState }}>
      {children}
    </Ctx.Provider>
  )
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}
