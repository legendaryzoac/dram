/**
 * Tiny hash router. The sibling sites are single-view SPAs, but dram has a
 * list ↔ detail structure plus a coffee tab, so a minimal hash router keeps
 * deep-links working (and PWA-friendly) without pulling in react-router.
 *
 *   #/                 -> bottle list (the cabinet — alcohol)
 *   #/coffee           -> coffee list (the coffee bar)
 *   #/pair             -> pairing (what to pour with a dish or a cigar)
 *   #/account          -> account hub (your notes, palate, picks)
 *   #/bottles/:id      -> bottle detail
 *   #/add              -> add-bottle form (defaults to a cabinet type)
 *   #/add/coffee       -> add-bottle form (defaults to coffee)
 *   #/scan             -> scan a label into the add form (scanner group)
 *   #/bottles/:id/note -> bottle detail with the note form open
 *   #/bottles/:id/edit -> edit-bottle form
 *   #/tasting          -> group tasting (unlinked: host a code / join with one)
 *   #/tasting/:code    -> the same, code prefilled (the link a host shares)
 */
import { useEffect, useState } from 'react'
import type { BeverageFamily } from './types'

/** The top-nav tabs: the two family lists plus the pairing screen. */
export type NavTab = BeverageFamily | 'pair'

export type Route =
  | { name: 'list'; family: BeverageFamily }
  | { name: 'pair' }
  | { name: 'account' }
  | { name: 'detail'; id: string; logNote?: boolean }
  | { name: 'add'; family: BeverageFamily }
  | { name: 'scan' }
  | { name: 'edit'; id: string }
  | { name: 'tasting'; code?: string }

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  const parts = path.split('/').filter(Boolean) // e.g. ['bottles','b-1','edit']

  if (parts.length === 0) return { name: 'list', family: 'alcohol' }
  if (parts[0] === 'coffee') return { name: 'list', family: 'coffee' }
  if (parts[0] === 'pair') return { name: 'pair' }
  if (parts[0] === 'account') return { name: 'account' }
  if (parts[0] === 'tasting') {
    return parts[1]
      ? { name: 'tasting', code: decodeURIComponent(parts[1]) }
      : { name: 'tasting' }
  }
  if (parts[0] === 'scan') return { name: 'scan' }
  if (parts[0] === 'add') {
    return { name: 'add', family: parts[1] === 'coffee' ? 'coffee' : 'alcohol' }
  }
  if (parts[0] === 'bottles' && parts[1]) {
    if (parts[2] === 'edit') return { name: 'edit', id: parts[1] }
    return { name: 'detail', id: parts[1], logNote: parts[2] === 'note' }
  }
  return { name: 'list', family: 'alcohol' }
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() =>
    parseHash(window.location.hash),
  )
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function navigate(to: string): void {
  const target = to.startsWith('#') ? to : `#${to}`
  if (window.location.hash === target) {
    // Same hash — hashchange won't fire; nudge scroll to top instead.
    window.scrollTo({ top: 0 })
    return
  }
  window.location.hash = target
  window.scrollTo({ top: 0 })
}

export const href = {
  list: (family: BeverageFamily = 'alcohol') =>
    family === 'coffee' ? '#/coffee' : '#/',
  pair: () => '#/pair',
  account: () => '#/account',
  detail: (id: string) => `#/bottles/${id}`,
  add: (family: BeverageFamily = 'alcohol') =>
    family === 'coffee' ? '#/add/coffee' : '#/add',
  scan: () => '#/scan',
  note: (id: string) => `#/bottles/${id}/note`,
  edit: (id: string) => `#/bottles/${id}/edit`,
  tasting: (code?: string) => (code ? `#/tasting/${code}` : '#/tasting'),
}
