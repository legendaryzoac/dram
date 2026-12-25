import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyResultV2,
} from 'aws-lambda'
import {
  handleCreateBottle,
  handleDeleteBottle,
  handleGetBottle,
  handleListBottles,
  handleUpdateBottle,
} from './bottles'
import { json, noContent } from './http'
import { handleCreateNote, handleListNotes, handleUpdateNote } from './notes'
import { handlePairing } from './pairings'
import { handleScan } from './scan'
import { handleRecommendations } from './recommendations'
import {
  handleCreateTasting,
  handleCreateTastingNote,
  handleEndTasting,
  handleGetTasting,
  handleListTastings,
} from './tastings'
import { SCANNER_GROUP } from './types'

// The HTTP API's JWT authorizer (Cognito) gates every write route, so a request
// that reaches this Lambda on a write path is already authenticated. We treat a
// present `authorizer.jwt` as the auth signal and 401 otherwise — belt-and-
// suspenders in case a route is ever misconfigured as public. The sub doubles
// as the note-author identity for edit ownership checks.
function callerSub(event: APIGatewayProxyEventV2WithJWTAuthorizer): string | null {
  const sub = event.requestContext.authorizer?.jwt?.claims?.sub
  return typeof sub === 'string' && sub.length > 0 ? sub : null
}

/** Whether the caller is in a Cognito group. The HTTP API flattens the token's
 *  `cognito:groups` array into one string: "[scanner friends]". */
function inGroup(event: APIGatewayProxyEventV2WithJWTAuthorizer, group: string): boolean {
  const claim = event.requestContext.authorizer?.jwt?.claims?.['cognito:groups']
  const groups = Array.isArray(claim)
    ? claim.map(String)
    : String(claim ?? '').replace(/^\[|\]$/g, '').split(/[\s,]+/)
  return groups.includes(group)
}

export async function handler(
  event: APIGatewayProxyEventV2WithJWTAuthorizer,
): Promise<APIGatewayProxyResultV2> {
  const method = event.requestContext.http.method
  const origin = event.headers?.origin ?? event.headers?.Origin

  // CORS preflight: the HTTP API answers OPTIONS itself, but handle it too so
  // the function is correct if ever invoked directly.
  if (method === 'OPTIONS') return noContent(origin)

  // Prefer the routeKey the HTTP API resolved (e.g. "GET /bottles/{id}"), which
  // gives us path params for free; fall back to method+path for direct invokes.
  const routeKey = event.routeKey && event.routeKey !== '$default'
    ? event.routeKey
    : `${method} ${event.rawPath}`
  const params = event.pathParameters ?? {}
  const id = params.id
  const noteId = params.noteId
  const code = params.code
  const sub = callerSub(event)

  try {
    // --- public reads ---
    if (routeKey === 'GET /health') return json(200, { ok: true }, origin)
    if (routeKey === 'GET /bottles') return await handleListBottles(origin)
    if (routeKey === 'GET /notes') return await handleListNotes(origin)
    if (routeKey === 'GET /bottles/{id}' && id) {
      return await handleGetBottle(id, origin)
    }
    if (routeKey === 'GET /bottles/{id}/recommendations' && id) {
      return await handleRecommendations(id, false, origin)
    }

    // --- group tastings, guest side: the code in the path is the credential ---
    if (routeKey === 'GET /tastings/{code}' && code) {
      return await handleGetTasting(code, origin)
    }
    if (routeKey === 'POST /tastings/{code}/bottles/{id}/notes' && code && id) {
      return await handleCreateTastingNote(code, id, event, origin)
    }

    // --- authed writes ---
    if (routeKey === 'POST /bottles') {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleCreateBottle(event, origin)
    }
    if (routeKey === 'PUT /bottles/{id}' && id) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleUpdateBottle(id, event, origin)
    }
    if (routeKey === 'DELETE /bottles/{id}' && id) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleDeleteBottle(id, origin)
    }
    if (routeKey === 'POST /bottles/{id}/notes' && id) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleCreateNote(id, event, sub, origin)
    }
    if (routeKey === 'PUT /bottles/{id}/notes/{noteId}' && id && noteId) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleUpdateNote(id, noteId, event, sub, origin)
    }
    // The same recommendations with Haiku's narration: a model call, so authed.
    if (routeKey === 'GET /bottles/{id}/recommendations/narrated' && id) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleRecommendations(id, true, origin)
    }
    // Pairing narration is a model call with free-text input, so it sits
    // behind auth even though it writes nothing.
    if (routeKey === 'POST /pairings') {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handlePairing(event, origin)
    }

    // Label scanning: a vision call, open only to the scanner group.
    if (routeKey === 'POST /scan') {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      if (!inGroup(event, SCANNER_GROUP)) return json(403, { error: 'forbidden' }, origin)
      return await handleScan(event, origin)
    }

    // Group tastings, host side.
    if (routeKey === 'POST /tastings') {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleCreateTasting(event, sub, origin)
    }
    if (routeKey === 'GET /tastings') {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleListTastings(sub, origin)
    }
    if (routeKey === 'DELETE /tastings/{code}' && code) {
      if (!sub) return json(401, { error: 'unauthorized' }, origin)
      return await handleEndTasting(code, sub, origin)
    }

    return json(404, { error: 'not found' }, origin)
  } catch (err) {
    console.error('unhandled error', routeKey, err)
    return json(500, { error: 'internal error' }, origin)
  }
}
