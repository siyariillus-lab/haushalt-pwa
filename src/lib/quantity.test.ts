import { describe, expect, it } from 'vitest'
import { mergeMenge, normalizeKey, parseQuantity } from './quantity'

describe('parseQuantity', () => {
  it.each([
    ['2 Milch', 'Milch', '2'],
    ['Milch 2', 'Milch', '2'],
    ['500g Mehl', 'Mehl', '500g'],
    ['500 g Mehl', 'Mehl', '500g'],
    ['Eier x6', 'Eier', '6'],
    ['Eier x 6', 'Eier', '6'],
    ['6x Eier', 'Eier', '6'],
    ['Eier 6x', 'Eier', '6'],
    ['1,5 l Milch', 'Milch', '1,5l'],
    ['Mehl 1kg', 'Mehl', '1kg'],
    ['2 Packungen Spaghetti', 'Spaghetti', '2 Packungen'],
    ['Rahm 2 Becher', 'Rahm', '2 Becher'],
    ['  rote   Peperoni 3 ', 'rote Peperoni', '3'],
  ])('%s → %s / %s', (input, name, menge) => {
    expect(parseQuantity(input)).toEqual({ name, menge })
  })

  it.each(['Milch', '7up', 'Coca Cola', 'WC-Papier'])('ohne Menge: %s', (input) => {
    expect(parseQuantity(input)).toEqual({ name: input, menge: null })
  })

  it('reine Zahl bleibt Name', () => {
    expect(parseQuantity('42')).toEqual({ name: '42', menge: null })
  })

  it('leer', () => {
    expect(parseQuantity('   ')).toEqual({ name: '', menge: null })
  })
})

describe('normalizeKey', () => {
  it('lowercase + trim + Leerzeichen', () => {
    expect(normalizeKey('  Rote   PEPERONI ')).toBe('rote peperoni')
  })
})

describe('mergeMenge', () => {
  it('addiert Zahlen', () => expect(mergeMenge('2', '3')).toBe('5'))
  it('addiert gleiche Einheit', () => expect(mergeMenge('500g', '250g')).toBe('750g'))
  it('neue Menge gewinnt bei anderer Einheit', () => expect(mergeMenge('1kg', '500g')).toBe('500g'))
  it('null-Fälle', () => {
    expect(mergeMenge(null, '2')).toBe('2')
    expect(mergeMenge('2', null)).toBe('2')
    expect(mergeMenge(null, null)).toBe(null)
  })
})
