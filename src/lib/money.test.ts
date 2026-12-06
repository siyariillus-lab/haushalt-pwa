import { describe, expect, it } from 'vitest'
import { formatCHF, parseCHF } from './money'

const norm = (s: string) => s.replace(/[  ]/g, ' ').replace(/[’']/g, "'")

describe('parseCHF', () => {
  it.each([
    ['12.50', 12.5],
    ['12,50', 12.5],
    ['12', 12],
    ['12.-', 12],
    ['12,-', 12],
    ['CHF 9.90', 9.9],
    ['Fr. 3,05', 3.05],
    ["1'234.50", 1234.5],
    ['1’234,50', 1234.5],
    ['1.234,50', 1234.5],
    ['1,234.50', 1234.5],
    ['0.999', 1],
  ])('%s → %s', (input, expected) => {
    expect(parseCHF(input)).toBe(expected)
  })
  it('leer → null', () => expect(parseCHF('  ')).toBeNull())
  it.each(['abc', '12..5', '1,2,3', '-5'])('ungültig: %s', (input) => {
    expect(parseCHF(input)).toBeNaN()
  })
})

describe('formatCHF', () => {
  it('formatiert mit 2 Nachkommastellen', () => {
    expect(norm(formatCHF(12.5))).toBe('CHF 12.50')
    expect(norm(formatCHF(0))).toBe('CHF 0.00')
  })
  it('Tausendertrennzeichen', () => {
    expect(norm(formatCHF(1234.5))).toBe("CHF 1'234.50")
  })
})
