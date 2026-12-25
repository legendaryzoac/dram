import { describe, expect, it } from 'vitest'
import { fitWithin } from './photo'
import { findLogged } from './scan'
import type { Bottle, BottleStatus, ScanFields } from './types'

function bottle(
  name: string,
  producer: string,
  type = 'scotch',
  more: { grape?: string; vintage?: number; status?: BottleStatus; id?: string } = {},
): Bottle {
  return {
    id: name, name, producer, region: 'r', type, abv: 40, price: null, status: 'cabinet',
    createdAt: '', avgRating: null, flavorProfile: null, noteCount: 0, ...more,
  }
}

function scanned(name: string, producer?: string, type = 'scotch', more: Record<string, string> = {}) {
  const values = { name, producer, type, ...more }
  return Object.fromEntries(
    Object.entries(values).flatMap(([k, value]) =>
      value ? [[k, { value, source: 'label' }]] : [],
    ),
  ) as ScanFields
}

const match = (s: ScanFields, ...b: Bottle[]) => findLogged(s, b)?.id ?? null

describe('findLogged', () => {
  it('sees through how a label words the same bottle', () => {
    const laga = bottle('Lagavulin 16', 'Lagavulin')
    for (const name of ['Lagavulin 16 Year Old', 'Lagavulin Aged 16 Years', 'LAGAVULIN 16yo Single Malt Scotch Whisky', '16']) {
      expect(match(scanned(name, 'Lagavulin Distillery'), laga)).toBe('Lagavulin 16')
    }
    expect(match(scanned('Lagavulin 16'), laga)).toBe('Lagavulin 16')
    expect(
      match(
        scanned("Jack Daniel's Single Barrel Barrel Proof", "Jack Daniel's", 'tennessee whiskey'),
        bottle('Jack Daniel’s Single Barrel Barrel Proof', 'Jack Daniel Distillery', 'tennessee whiskey'),
      ),
    ).not.toBeNull()
  })

  it('keeps different bottlings apart', () => {
    expect(match(scanned('Lagavulin 12', 'Lagavulin'), bottle('Lagavulin 16', 'Lagavulin'))).toBeNull()
    expect(match(scanned('Ardbeg 10', 'Ardbeg'), bottle('Talisker 10', 'Talisker'))).toBeNull()
    expect(
      match(scanned('Woodford Reserve Rye', 'Woodford Reserve', 'rye'), bottle('Woodford Reserve Bourbon', 'Woodford Reserve', 'bourbon')),
    ).toBeNull()
    expect(
      match(scanned('Reserve 10', 'Foo Distillery'), bottle('Reserve 10', 'Bar Distillery')),
    ).toBeNull()
  })

  it('tells wines apart by grape and vintage, when both are known', () => {
    const cab = (vintage?: number) =>
      bottle('Caymus Cabernet Sauvignon', 'Caymus Vineyards', 'red wine', { grape: 'Cabernet Sauvignon', vintage })
    const s = (more: Record<string, string>) => scanned('Caymus', 'Caymus', 'red wine', more)
    expect(match(s({ grape: 'Cabernet Sauvignon', vintage: '2020' }), cab(2020))).not.toBeNull()
    expect(match(s({ grape: 'Cabernet Sauvignon', vintage: '2020' }), cab(2018))).toBeNull()
    expect(match(s({ grape: 'Cabernet Sauvignon', vintage: '2020' }), cab())).not.toBeNull()
    expect(match(s({ grape: 'Zinfandel' }), cab())).toBeNull()
  })

  it('stays within a family and prefers the one on the shelf', () => {
    expect(match(scanned('Halo', 'Halo', 'coffee'), bottle('Halo', 'Halo', 'gin'))).toBeNull()
    expect(
      match(
        scanned('Lagavulin 16', 'Lagavulin'),
        bottle('Lagavulin 16', 'Lagavulin', 'scotch', { status: 'finished', id: 'old' }),
        bottle('Lagavulin 16', 'Lagavulin', 'scotch', { id: 'shelf' }),
      ),
    ).toBe('shelf')
  })
})

describe('fitWithin', () => {
  it('shrinks to the long edge and never enlarges', () => {
    expect(fitWithin(3024, 4032, 2000)).toEqual({ width: 1500, height: 2000 })
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 })
  })
})
