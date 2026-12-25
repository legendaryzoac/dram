/**
 * The API seam. One interface, two implementations:
 *
 *   - `makeRealApi()`  — real `fetch` against `VITE_API_BASE_URL` (default
 *                        `/api`), Cognito JWT Bearer on writes, public GETs.
 *   - `makeMockApi()`  — in-memory, seeded with a full cabinet + coffee bar
 *                        (~21 entries with notes + recs), so every screen and
 *                        every write flow is exercisable with no deployed
 *                        backend.
 *
 * `getApi()` picks between them from `import.meta.env.VITE_USE_MOCK`. The mock
 * is the default so `vite dev` / preview work fully offline; set
 * `VITE_USE_MOCK=false` to talk to the real backend.
 *
 * Writes need an auth token. In real mode that is a Cognito JWT; in mock mode
 * any truthy string works (the mock never verifies it) so the demo "signed in"
 * toggle can drive write flows without Cognito.
 */
import type {
  Bottle,
  BottleDetail,
  BottleStatus,
  NewBottleInput,
  NewNoteInput,
  PairingNarration,
  PairingRequest,
  RecommendationResult,
  ScanResult,
  Tasting,
  TastingInvite,
  TastingNote,
} from './types'
import { makeMockApi } from './mockApi'

export interface DramApi {
  listBottles(): Promise<Bottle[]>
  /** Every tasting note in the corpus, newest first (GET /notes). */
  listNotes(): Promise<TastingNote[]>
  getBottle(id: string): Promise<BottleDetail>
  createBottle(input: NewBottleInput, token: string): Promise<Bottle>
  updateBottle(
    id: string,
    input: Partial<NewBottleInput>,
    token: string,
  ): Promise<Bottle>
  deleteBottle(id: string, token: string): Promise<void>
  addNote(
    bottleId: string,
    input: NewNoteInput,
    token: string,
  ): Promise<TastingNote>
  /** Edit an existing note — the API only allows the note's author. */
  updateNote(
    bottleId: string,
    noteId: string,
    input: NewNoteInput,
    token: string,
  ): Promise<TastingNote>
  /**
   * "Bottles like this". Signed in (a token), the ranking comes with Haiku's
   * narration; signed out it is the ranking alone.
   */
  getRecommendations(
    bottleId: string,
    token: string | null,
  ): Promise<RecommendationResult>
  /**
   * The narrated take on a pairing (layer 2), only ever requested when the
   * drinker submits a pairing.
   * Auth-gated: it is a model call with free-text input.
   */
  pairingNarration(
    input: PairingRequest,
    token: string,
  ): Promise<PairingNarration>
  /**
   * Read a photographed label (a base64 JPEG) into the add form's fields.
   * Only the scanner group may call it (403 otherwise); it stores nothing.
   */
  scanLabel(image: string, token: string): Promise<ScanResult>
  health(): Promise<{ ok: true }>

  // ---- group tastings ----
  /** Host: open a tasting; its code is good for TASTING_TTL_HOURS. */
  createTasting(input: { label?: string }, token: string): Promise<Tasting>
  /** Host: their tastings, newest first. */
  listTastings(token: string): Promise<Tasting[]>
  /** Host: end a tasting now; the code stops working. */
  endTasting(code: string, token: string): Promise<Tasting>
  /** Guest: check a code (404 unknown, 410 ended/expired). No token. */
  getTasting(code: string): Promise<TastingInvite>
  /** Guest: log a note with the code instead of an account. */
  addTastingNote(
    code: string,
    bottleId: string,
    input: NewNoteInput & { taster: string },
  ): Promise<TastingNote>
}

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

/** Mock unless explicitly disabled — keeps preview working with no backend. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

/** Raised for any non-2xx response so screens can show a message. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

async function parse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = (await res.json()) as { message?: string; error?: string }
      detail = body.message ?? body.error ?? detail
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail)
  }
  return res.json() as Promise<T>
}

/** A bottle as an API built before statuses existed sends it. */
type WireBottle = Omit<Bottle, 'status'> & { status?: BottleStatus }

/** Fill the status in when the API didn't: every such bottle is on the
 *  shelf, which is also what the API itself answers once it knows the field. */
function withStatus(b: WireBottle): Bottle {
  return { ...b, status: b.status ?? 'cabinet' }
}

function authHeaders(token: string, json: boolean): HeadersInit {
  const h: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (json) h['content-type'] = 'application/json'
  return h
}

export function makeRealApi(baseUrl = API_BASE_URL): DramApi {
  const url = (path: string) => `${baseUrl}${path}`
  return {
    async listBottles() {
      const list = await parse<WireBottle[]>(await fetch(url('/bottles')))
      return list.map(withStatus)
    },
    async listNotes() {
      return parse<TastingNote[]>(await fetch(url('/notes')))
    },
    async getBottle(id) {
      const detail = await parse<Omit<BottleDetail, 'bottle'> & { bottle: WireBottle }>(
        await fetch(url(`/bottles/${id}`)),
      )
      return { ...detail, bottle: withStatus(detail.bottle) }
    },
    async createBottle(input, token) {
      const res = await fetch(url('/bottles'), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return withStatus(await parse<WireBottle>(res))
    },
    async updateBottle(id, input, token) {
      const res = await fetch(url(`/bottles/${id}`), {
        method: 'PUT',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return withStatus(await parse<WireBottle>(res))
    },
    async deleteBottle(id, token) {
      const res = await fetch(url(`/bottles/${id}`), {
        method: 'DELETE',
        headers: authHeaders(token, false),
      })
      if (!res.ok && res.status !== 204) {
        throw new ApiError(res.status, res.statusText)
      }
    },
    async addNote(bottleId, input, token) {
      const res = await fetch(url(`/bottles/${bottleId}/notes`), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return parse<TastingNote>(res)
    },
    async updateNote(bottleId, noteId, input, token) {
      const res = await fetch(url(`/bottles/${bottleId}/notes/${noteId}`), {
        method: 'PUT',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return parse<TastingNote>(res)
    },
    async getRecommendations(bottleId, token) {
      if (token) {
        try {
          return await parse<RecommendationResult>(
            await fetch(url(`/bottles/${bottleId}/recommendations/narrated`), {
              headers: authHeaders(token, false),
            }),
          )
        } catch {
          // An API without the route yet, or an expired session: the public
          // ranking below still stands.
        }
      }
      return parse<RecommendationResult>(
        await fetch(url(`/bottles/${bottleId}/recommendations`)),
      )
    },
    async pairingNarration(input, token) {
      const res = await fetch(url('/pairings'), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return parse<PairingNarration>(res)
    },
    async scanLabel(image, token) {
      const res = await fetch(url('/scan'), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify({ image }),
      })
      return parse<ScanResult>(res)
    },
    async health() {
      return parse<{ ok: true }>(await fetch(url('/health')))
    },
    async createTasting(input, token) {
      const res = await fetch(url('/tastings'), {
        method: 'POST',
        headers: authHeaders(token, true),
        body: JSON.stringify(input),
      })
      return parse<Tasting>(res)
    },
    async listTastings(token) {
      return parse<Tasting[]>(
        await fetch(url('/tastings'), { headers: authHeaders(token, false) }),
      )
    },
    async endTasting(code, token) {
      const res = await fetch(url(`/tastings/${encodeURIComponent(code)}`), {
        method: 'DELETE',
        headers: authHeaders(token, false),
      })
      return parse<Tasting>(res)
    },
    async getTasting(code) {
      return parse<TastingInvite>(
        await fetch(url(`/tastings/${encodeURIComponent(code)}`)),
      )
    },
    async addTastingNote(code, bottleId, input) {
      const res = await fetch(
        url(`/tastings/${encodeURIComponent(code)}/bottles/${bottleId}/notes`),
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(input),
        },
      )
      return parse<TastingNote>(res)
    },
  }
}

let cached: DramApi | null = null

/** The app-wide client. Mock in dev/preview, real fetch when disabled. */
export function getApi(): DramApi {
  cached ??= USE_MOCK ? makeMockApi() : makeRealApi()
  return cached
}
