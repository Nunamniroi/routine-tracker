// QA №2: секунди > 59 — помилка введення; раніше поле віддавало «», і ціль мовчки стиралася
import { describe, expect, it } from 'vitest'
import { parseDuration } from './kit'
import { fmtDuration } from '../lib/date'

describe('parseDuration', () => {
  it('звичайні значення', () => {
    expect(parseDuration('7')).toBe(420)
    expect(parseDuration('7:00')).toBe(420)
    expect(parseDuration('0:59')).toBe(59)
    expect(parseDuration('75:30')).toBe(4530) // хвилин може бути більше 59
    expect(parseDuration('1:05:00')).toBe(3900)
  })
  it('секунди понад 59 — не число', () => {
    expect(parseDuration('7:75')).toBeNull()
    expect(parseDuration('0:60')).toBeNull()
    expect(parseDuration('1:75:00')).toBeNull()
    expect(parseDuration('1:05:60')).toBeNull()
  })
  it('усе, що показує fmtDuration, читається назад', () => {
    for (const s of [0, 59, 60, 420, 3599, 3600, 3661, 36000]) expect(parseDuration(fmtDuration(s))).toBe(s)
  })
})
