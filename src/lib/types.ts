export type Routine = 'morning' | 'evening'
export type HabitKind = 'check' | 'time' | 'number'
export type TimerMode = 'timer' | 'manual' | 'both'

export type Schedule =
  | { type: 'daily' }
  | { type: 'weekdays'; days: number[] } // 0 = Пн … 6 = Нд
  | { type: 'perWeek'; n: number }

export interface Habit {
  id: string
  name: string
  routine: Routine
  kind: HabitKind
  unit?: string // для kind = 'number' (км, повтори…)
  goal?: number // секунди для 'time', число для 'number'
  timerMode?: TimerMode
  valueRequired?: boolean
  schedule: Schedule
  createdAt: string // dayKey
  archived?: boolean
  /** Перерви справи (архів чи вручну): ці дні не рахуються ні в плюс, ні в мінус. to відсутнє — перерва триває (справа в архіві) */
  breaks?: HabitBreak[]
  order: number
}

export interface HabitBreak { from: string; to?: string }

export interface Entry {
  done: boolean
  value?: number // секунди для 'time'
  note?: string // необовʼязковий коментар до справи за цей день (повтори, самопочуття, травми…)
}

export interface DayLog {
  entries: Record<string, Entry>
  mood?: number // 1..5
  note?: string
}

export interface Relapse {
  at: number // ms
  loggedAt: number // ms — коли натиснули (для відміни 10 хв)
  trigger?: string
  note?: string
}

export interface Abstain {
  id: string
  name: string
  startAt: number // ms
  relapses: Relapse[]
  archived?: boolean
  order: number
}

export interface Pause {
  id: string
  from: string // dayKey, включно
  to: string // dayKey, включно
  reason: string
}

export interface DayRules {
  morningMin: number // мінімум ранкових справ
  eveningMin: number // мінімум вечірніх справ
  totalMin: number // застаріле: більше не діє
  grace: boolean // 1 неповний день не ламає стрік
}

export interface Settings {
  dayStartHour: number
  rules?: DayRules
  remindMorning: { on: boolean; time: string }
  remindEvening: { on: boolean; time: string }
  theme?: 'auto' | 'morning' | 'day' | 'noon' | 'evening' | 'night' | 'dark'
  place?: { lat: number; lon: number; name: string } // для сходу/заходу сонця
}

export interface State {
  version: 1
  habits: Habit[]
  abstains: Abstain[]
  days: Record<string, DayLog>
  pauses: Pause[]
  settings: Settings
  onboarded: boolean
  achievements?: Record<string, number> // id → коли отримано (ms)
  achFrom?: Record<string, number> // 'all' або 'scope:refId' → з якого моменту рахувати досягнення заново
  /** історія обовʼязковості: з дня from справа habitId обовʼязкова (on) чи ні */
  mandatoryLog?: { from: string; habitId: string; on: boolean }[]
}
