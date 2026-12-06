import { describe, expect, it } from 'vitest'
import { daysUntil, deadlineStatus, formatDate, isDueSoon, isRecentlyOverdue, isValidISODate, sortEntries, summarizeDeadlines, todayISO } from './dates'

const T = '2026-12-06'

describe('daysUntil', () => {
  it('heute = 0', () => expect(daysUntil(T, T)).toBe(0))
  it('über Monats-/Jahreswechsel', () => {
    expect(daysUntil('2027-01-01', T)).toBe(26)
    expect(daysUntil('2026-11-30', T)).toBe(-6)
  })
  it('Sommerzeit-Umstellung verfälscht nicht', () => {
    expect(daysUntil('2027-03-29', '2027-03-27')).toBe(2)
  })
})

describe('14-Tage-Fenster', () => {
  it('inkl. heute und Tag 14', () => {
    expect(isDueSoon(T, T)).toBe(true)
    expect(isDueSoon('2026-12-20', T)).toBe(true)
    expect(isDueSoon('2026-12-21', T)).toBe(false)
    expect(isDueSoon('2026-12-05', T)).toBe(false)
    expect(isDueSoon(null, T)).toBe(false)
  })
  it('Status', () => {
    expect(deadlineStatus('2026-12-05', T)).toBe('overdue')
    expect(deadlineStatus('2026-12-10', T)).toBe('soon')
    expect(deadlineStatus('2027-06-01', T)).toBe('later')
    expect(deadlineStatus(null, T)).toBe('none')
  })
  it('kürzlich überfällig (30 Tage)', () => {
    expect(isRecentlyOverdue('2026-12-05', T)).toBe(true)
    expect(isRecentlyOverdue('2026-11-06', T)).toBe(true)
    expect(isRecentlyOverdue('2026-11-05', T)).toBe(false)
  })
  it('summary', () => {
    const s = summarizeDeadlines(
      [{ ablaufDatum: T }, { ablaufDatum: '2026-12-15' }, { ablaufDatum: '2026-12-01' }, { ablaufDatum: '2020-01-01' }, { ablaufDatum: null }],
      T,
    )
    expect(s).toEqual({ soon: 2, overdue: 1 })
  })
})

describe('Formatierung/Validierung', () => {
  it('dd.MM.yyyy', () => expect(formatDate('2026-03-07')).toBe('07.03.2026'))
  it('ungültig → leer', () => expect(formatDate('2026-02-30')).toBe(''))
  it('isValidISODate', () => {
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('2027-02-29')).toBe(false)
  })
  it('todayISO lokal', () => expect(todayISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'))
})

describe('sortEntries', () => {
  it('überfällig → Fristen aufsteigend → neueste', () => {
    const e = (id: string, ablaufDatum: string | null, startDatum: string | null, createdAt = 0) => ({ id, ablaufDatum, startDatum, createdAt })
    const sorted = sortEntries(
      [
        e('alt', null, '2025-01-01'),
        e('neu', null, '2026-11-01'),
        e('frist-spaet', '2027-05-01', null),
        e('frist-bald', '2026-12-10', null),
        e('ueberfaellig', '2026-12-01', null),
        e('lange-abgelaufen', '2024-01-01', '2023-01-01'),
      ],
      T,
    )
    expect(sorted.map((x) => x.id)).toEqual(['ueberfaellig', 'frist-bald', 'frist-spaet', 'neu', 'alt', 'lange-abgelaufen'])
  })
})
