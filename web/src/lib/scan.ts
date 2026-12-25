/**
 * Is a scanned bottle one that's already logged? Plain string matching over
 * the list, so it is predictable and never invents a match: "Lagavulin Aged 16
 * Years" is Lagavulin 16, and Lagavulin 12 is not.
 */
import { familyOf, type Bottle, type ScanFields } from './types'

/** Words that label the same bottle on one side and not the other. Anything
 *  that tells two bottlings apart (rye, single barrel, 12) must stay out. */
const FILLER = new Set([
  'the', 'and', 'of', 'aged', 'year', 'years', 'old', 'yr', 'yrs', 'yo',
  'whisky', 'whiskey', 'scotch', 'bourbon', 'wine', 'coffee',
])

/** Lowercase words, accents and possessives folded: "Jack Daniel's" -> jack, daniel. */
function words(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/['’.]/g, '')
    .replace(/(\d)(yo|yrs?|years?)\b/g, '$1 $2')
    .replace(/single malt/g, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== '')
}

interface Identity {
  name: string
  producer: string
  grape?: string
  vintage?: number
}

function sameBottle(a: Identity, b: Identity): boolean {
  if (a.vintage && b.vintage && a.vintage !== b.vintage) return false
  const grapeA = words(a.grape ?? '').join(' ')
  const grapeB = words(b.grape ?? '').join(' ')
  if (grapeA && grapeB && grapeA !== grapeB) return false

  // They must share a maker, wherever each side wrote it down...
  const makersA = words(a.producer).filter((w) => !FILLER.has(w))
  const makersB = words(b.producer).filter((w) => !FILLER.has(w))
  const allA = new Set([...makersA, ...words(a.name)])
  const allB = new Set([...makersB, ...words(b.name)])
  if (
    !makersA.some((w) => !MAKER_NOUNS.has(w) && allB.has(w)) &&
    !makersB.some((w) => !MAKER_NOUNS.has(w) && allA.has(w))
  ) {
    return false
  }

  // ...and what's left of the names, once the maker, grape and vintage are
  // set aside, must be the same words.
  const aside = new Set([
    ...FILLER,
    ...makersA,
    ...makersB,
    ...words(a.grape ?? ''),
    ...words(b.grape ?? ''),
    ...[a.vintage, b.vintage].filter(Boolean).map(String),
  ])
  const rest = (name: string) =>
    [...new Set(words(name).filter((w) => !aside.has(w)))].sort().join(' ')
  return rest(a.name) === rest(b.name)
}

/** Words that describe any maker, so sharing one means nothing. */
const MAKER_NOUNS = new Set([
  'distillery', 'distillers', 'distilling', 'distilleries', 'winery', 'wines',
  'vineyard', 'vineyards', 'cellars', 'estate', 'estates', 'chateau', 'domaine',
  'bodega', 'bodegas', 'roasters', 'roasting', 'roastery', 'co', 'company',
  'inc', 'ltd', 'spirits', 'brands', 'house', 'de', 'la', 'le', 'du', 'del', 'di',
])

/** The logged bottle a scan matches, one on the shelf before one that's
 *  finished or was tasted elsewhere; null when it's new. */
export function findLogged(fields: ScanFields, bottles: readonly Bottle[]): Bottle | null {
  if (!fields.name) return null
  const scanned: Identity = {
    name: fields.name.value,
    // Without a producer, the name has to carry it ("Lagavulin 16").
    producer: fields.producer?.value ?? '',
    grape: fields.grape?.value,
    vintage: fields.vintage ? Number(fields.vintage.value) : undefined,
  }
  const matches = bottles.filter(
    (b) =>
      (!fields.type || familyOf(b.type) === familyOf(fields.type.value)) &&
      sameBottle(scanned, b),
  )
  return matches.find((b) => b.status === 'cabinet') ?? matches[0] ?? null
}
