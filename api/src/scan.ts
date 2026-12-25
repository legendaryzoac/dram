import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from 'aws-lambda'
import { readLabel } from './bedrock'
import { json } from './http'
import {
  ROAST_LEVELS,
  SCAN_FIELDS,
  SCAN_MAX_IMAGE_CHARS,
  SCAN_TYPES,
  familyOf,
  normalizeRoast,
  type ScanField,
  type ScanFieldName,
  type ScanResult,
} from './types'

/**
 * POST /scan (scanner group) -> ScanResult.
 *
 * Reads one photographed label with Haiku and answers with the add form's
 * fields. It writes nothing: the photo is dropped after the call, and the
 * bottle is saved by the ordinary POST /bottles once the drinker has checked
 * the form. Unlike narration there is nothing to degrade to, so Bedrock
 * trouble is a 502.
 */

/** Same ceilings POST /bottles enforces, so a scan always saves as shown. */
const MAX_CHARS: Record<ScanFieldName, number> = {
  name: 200,
  producer: 200,
  region: 120,
  type: 60,
  abv: 10,
  vintage: 4,
  grape: 120,
  style: 120,
  roast: 120,
  process: 120,
}

/** The base64 JPEG from a request body; null if it isn't one, 'too-large'
 *  past the cap. Every base64 JPEG opens with the same marker bytes. */
export function parseScanBody(event: APIGatewayProxyEventV2): string | null | 'too-large' {
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64').toString('utf8')
    : (event.body ?? '')
  if (raw.length > SCAN_MAX_IMAGE_CHARS + 100) return 'too-large'
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return null
  }
  const image = (body as { image?: unknown } | null)?.image
  if (typeof image !== 'string') return null
  return image.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(image) ? image : null
}

/** A field's value as the form can take it, or null to leave it out. */
function clean(name: ScanFieldName, field: ScanField): string | null {
  const v = field.value.trim()
  if (v === '' || v.length > MAX_CHARS[name]) return null
  switch (name) {
    case 'type':
      return (SCAN_TYPES as readonly string[]).includes(v) ? v : null
    // Strength and vintage differ between bottles of the same thing, so only
    // what is printed on this one counts.
    case 'abv': {
      const n = Number(v.replace(/\s*%$/, ''))
      return field.source === 'label' && n > 0 && n <= 100 ? String(n) : null
    }
    case 'vintage':
      return field.source === 'label' && /^(1[789]|20)\d\d$/.test(v) ? v : null
    case 'roast': {
      const roast = normalizeRoast(v)
      return (ROAST_LEVELS as readonly string[]).includes(roast) ? roast : null
    }
    default:
      return v
  }
}

/** Check the model's answer field by field. Anything malformed is left out;
 *  without a name there is nothing to log, so that reads as unreadable. */
export function toScanResult(answer: unknown): ScanResult {
  if (typeof answer !== 'object' || answer === null) return { readable: false }
  const a = answer as Record<string, unknown>
  if (a.readable !== true) return { readable: false }
  const fields: Partial<Record<ScanFieldName, ScanField>> = {}
  for (const name of SCAN_FIELDS) {
    const f = a[name] as Partial<ScanField> | null | undefined
    if (typeof f?.value !== 'string') continue
    if (f.source !== 'label' && f.source !== 'inferred') continue
    const value = clean(name, { value: f.value, source: f.source })
    if (value !== null) fields[name] = { value, source: f.source }
  }
  if (!fields.name) return { readable: false }
  if (fields.type && familyOf(fields.type.value) === 'coffee') delete fields.abv
  return { readable: true, fields }
}

export async function handleScan(
  event: APIGatewayProxyEventV2,
  origin?: string,
): Promise<APIGatewayProxyResultV2> {
  const image = parseScanBody(event)
  if (image === 'too-large') return json(413, { error: 'photo too large' }, origin)
  if (!image) return json(400, { error: 'image must be a base64 JPEG' }, origin)
  try {
    return json(200, toScanResult(await readLabel(image)), origin)
  } catch (err) {
    console.error('label scan failed:', err)
    return json(502, { error: 'the label reader is unavailable right now' }, origin)
  }
}
