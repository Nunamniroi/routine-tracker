// QA №1: пошкоджена резервна копія не має підмінювати дані (білий екран після перезапуску)
import { describe, expect, it } from 'vitest'
import { isValidBackup, parseBackup } from './store'

const habit = { id: 'h1', name: 'Душ', routine: 'morning', kind: 'time', schedule: { type: 'daily' }, createdAt: '2026-11-01', order: 0, goal: 420 }
const good = {
  version: 1, habits: [habit],
  days: { '2026-11-02': { entries: { h1: { done: true, value: 300 } }, mood: 4, note: 'ок' } },
  abstains: [{ id: 'a1', name: 'Солодке', startAt: 1, order: 0, relapses: [{ at: 2, loggedAt: 3 }] }],
  pauses: [{ id: 'p1', from: '2026-11-05', to: '2026-11-06', reason: 'Хвороба' }],
  settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: false, time: '21:00' }, rules: { morningMin: 1, eveningMin: 0, totalMin: 0, grace: true } },
  onboarded: true, achievements: { x: 1 }, mandatoryLog: [{ from: '2026-11-01', habitId: 'h1', on: true }],
}
const file = (d: unknown) => new File([JSON.stringify(d)], 'routine-backup.json')

describe('резервна копія', () => {
  it('правильна копія приймається', async () => {
    expect(isValidBackup(good)).toBe(true)
    expect((await parseBackup(file(good))).days['2026-11-02'].entries.h1.value).toBe(300)
  })
  it('копія першої версії без нових полів приймається', () => {
    expect(isValidBackup({ version: 1, habits: [habit], abstains: [], days: {}, pauses: [], settings: { dayStartHour: 4, remindMorning: { on: true, time: '09:00' }, remindEvening: { on: true, time: '21:00' } }, onboarded: true })).toBe(true)
    expect(isValidBackup({ version: 1, habits: [] })).toBe(true)
  })
  it('значення null (Infinity у JSON) не блокує відновлення', () => {
    expect(isValidBackup({ ...good, days: { '2026-11-02': { entries: { h1: { done: true, value: null } } } } })).toBe(true)
  })
  it('коментар до справи зберігається в копії, зокрема на незробленому дні', () => {
    expect(isValidBackup({ ...good, days: { '2026-11-02': { entries: { h1: { done: true, value: 300, note: 'по 12 повторів' }, h2: { done: false, note: 'травма' } } } } })).toBe(true)
    expect(isValidBackup({ ...good, days: { '2026-11-02': { entries: { h1: { done: true, note: 5 } } } } })).toBe(false)
  })
  it('перерви справи зберігаються в копії; зламані — ні', () => {
    const h = (breaks: unknown) => ({ ...good, habits: [{ ...good.habits[0], breaks }] })
    expect(isValidBackup(h([{ from: '2026-11-01', to: '2026-11-10' }, { from: '2026-12-01' }]))).toBe(true)
    expect(isValidBackup(h([{ from: 'вчора' }]))).toBe(false)
    expect(isValidBackup(h('так'))).toBe(false)
  })
  const bad: [string, unknown][] = [
    ['days — рядок, abstains — null (зі звіту)', { version: 1, habits: [], days: 'oops', abstains: null }],
    ['days: null', { ...good, days: null }],
    ['справа без полів', { ...good, habits: [{ id: 'x' }] }],
    ['справа з невідомою рутиною', { ...good, habits: [{ ...habit, routine: 'noon' }] }],
    ['розклад без днів', { ...good, habits: [{ ...habit, schedule: { type: 'weekdays' } }] }],
    ['день без entries', { ...good, days: { '2026-11-02': {} } }],
    ['ключ дня не дата', { ...good, days: { abc: { entries: {} } } }],
    ['відмітка з рядком у value', { ...good, days: { '2026-11-02': { entries: { h1: { done: true, value: '5' } } } } }],
    ['зрив без дати', { ...good, abstains: [{ ...good.abstains[0], relapses: [{}] }] }],
    ['пауза з null', { ...good, pauses: [null] }],
    ['settings — рядок', { ...good, settings: 'x' }],
    ['година початку дня 99', { ...good, settings: { ...good.settings, dayStartHour: 99 } }],
    ['інша версія', { ...good, version: 2 }],
    ['не обʼєкт', [1, 2]],
  ]
  for (const [name, d] of bad) it(`відхиляється: ${name}`, async () => {
    expect(isValidBackup(d)).toBe(false)
    await expect(parseBackup(file(d))).rejects.toThrow()
  })
})
