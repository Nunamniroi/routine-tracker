// «Чисті дні за 30» — не обнуляються після зриву (ідея користувача, 2 грудня)
import { describe, expect, it } from 'vitest'
import type { Abstain } from './types'
import { cleanDays } from './streaks'

const at = (s: string) => new Date(s).getTime() // локальний час (TZ=Europe/Kyiv)
const mk = (start: string, rel: string[]): Abstain => ({ id: 'a', name: 'a', startAt: at(start), order: 0, relapses: rel.map(r => ({ at: at(r), loggedAt: at(r) })) })
const NOW = at('2026-12-02T10:00')

describe('cleanDays', () => {
  it('нова звичка: рахує від дня початку', () => {
    // 22.11 … 02.12 = 11 днів; зриви 25.11 і 30.11 → 9 чистих
    expect(cleanDays(mk('2026-11-22T12:00', ['2026-11-25T20:00', '2026-11-30T09:30']), NOW)).toEqual({ clean: 9, total: 11 })
  })
  it('стара звичка: лише останні 30 днів; два зриви в один день — мінус один день', () => {
    // вікно 03.11 … 02.12; зрив 23.10 поза вікном; 27.11 двічі; сьогодні один → 30 − 2 = 28
    expect(cleanDays(mk('2026-09-01T08:00', ['2026-10-23T10:00', '2026-11-27T08:00', '2026-11-27T22:00', '2026-12-02T09:00']), NOW)).toEqual({ clean: 28, total: 30 })
  })
  it('щойно зірвався — не нуль', () => {
    expect(cleanDays(mk('2026-10-01T08:00', ['2026-12-02T09:59']), NOW)).toEqual({ clean: 29, total: 30 })
  })
  it('день початку сьогодні', () => {
    expect(cleanDays(mk('2026-12-02T08:00', []), NOW)).toEqual({ clean: 1, total: 1 })
  })
  it('межа місяця і перехід на зимовий час', () => {
    // 20.10 … 18.11 (30 днів), 25.10 перехід часу; зрив 25.10 01:30 → 29
    expect(cleanDays(mk('2026-01-01T00:00', ['2026-10-25T01:30']), at('2026-11-18T23:00'))).toEqual({ clean: 29, total: 30 })
  })
})
