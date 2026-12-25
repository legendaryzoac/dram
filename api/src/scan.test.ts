import { describe, expect, it, vi } from 'vitest'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { BOTTLE_TYPES } from '../../web/src/lib/types'

vi.mock('./bedrock', () => ({ readLabel: vi.fn() }))

import { readLabel } from './bedrock'
import { handler } from './handler'
import { toScanResult } from './scan'
import { SCAN_MAX_IMAGE_CHARS, SCAN_TYPES } from './types'

const label = (value: string) => ({ value, source: 'label' })
const inferred = (value: string) => ({ value, source: 'inferred' })
const JPEG = '/9j/4AAQSkZJRg=='

function scanEvent(body: unknown, claims?: Record<string, unknown>) {
  return {
    routeKey: 'POST /scan',
    rawPath: '/scan',
    headers: {},
    requestContext: {
      http: { method: 'POST' },
      authorizer: claims ? { jwt: { claims, scopes: [] } } : undefined,
    },
    isBase64Encoded: false,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer
}

async function post(body: unknown, claims?: Record<string, unknown>) {
  const r = (await handler(scanEvent(body, claims))) as { statusCode: number; body: string }
  return { status: r.statusCode, body: JSON.parse(r.body) }
}

const member = { sub: 'u1', 'cognito:groups': '[scanner]' }

describe('POST /scan access', () => {
  it('is closed to everyone outside the scanner group, before any model call', async () => {
    expect((await post({ image: JPEG })).status).toBe(401)
    for (const groups of [undefined, '[]', '[friends]', '[not-scanner scanners]']) {
      expect((await post({ image: JPEG }, { sub: 'u1', 'cognito:groups': groups })).status).toBe(403)
    }
    expect(readLabel).not.toHaveBeenCalled()
  })

  it('reads the group from either shape the claim arrives in', async () => {
    vi.mocked(readLabel).mockResolvedValue({ readable: true, name: label('Lagavulin 16') })
    for (const groups of ['[scanner]', '[friends scanner]', ['scanner']]) {
      const res = await post({ image: JPEG }, { sub: 'u1', 'cognito:groups': groups })
      expect(res).toEqual({
        status: 200,
        body: { readable: true, fields: { name: label('Lagavulin 16') } },
      })
    }
  })

  it('rejects anything but a base64 JPEG of a sane size', async () => {
    vi.mocked(readLabel).mockClear()
    for (const body of ['nope', {}, { image: 7 }, { image: 'iVBORw0KGgo=' }, { image: '/9j/ "x' }]) {
      expect((await post(body, member)).status).toBe(400)
    }
    const huge = { image: '/9j/' + 'A'.repeat(SCAN_MAX_IMAGE_CHARS + 200) }
    expect((await post(huge, member)).status).toBe(413)
    expect(readLabel).not.toHaveBeenCalled()
  })

  it('answers 502 when Bedrock is down', async () => {
    vi.mocked(readLabel).mockRejectedValueOnce(new Error('AccessDeniedException'))
    expect((await post({ image: JPEG }, member)).status).toBe(502)
  })
})

describe('toScanResult', () => {
  it('keeps what the label settles and drops the rest', () => {
    expect(
      toScanResult({
        readable: true,
        name: label(' Caymus Cabernet '),
        producer: inferred('Caymus Vineyards'),
        region: { value: '', source: 'unknown' },
        type: inferred('red wine'),
        abv: label('14.6%'),
        vintage: label('2020'),
        style: { value: 'guess', source: 'unknown' },
      }),
    ).toEqual({
      readable: true,
      fields: {
        name: label('Caymus Cabernet'),
        producer: inferred('Caymus Vineyards'),
        type: inferred('red wine'),
        abv: label('14.6'),
        vintage: label('2020'),
      },
    })
  })

  it('never takes an inferred strength or vintage', () => {
    const r = toScanResult({
      readable: true, name: label('X'), abv: inferred('43'), vintage: inferred('2018'),
    })
    expect(r).toEqual({ readable: true, fields: { name: label('X') } })
  })

  it('drops values the form could not take', () => {
    const r = toScanResult({
      readable: true, name: label('X'), type: label('beer'), abv: label('430'),
      vintage: label('NV'), roast: label('blonde'), region: label('r'.repeat(121)),
    })
    expect(r).toEqual({ readable: true, fields: { name: label('X') } })
  })

  it('normalizes roast and gives coffee no strength', () => {
    expect(
      toScanResult({
        readable: true, name: label('Halo'), type: label('coffee'), roast: label('Medium Dark'), abv: label('5'),
      }),
    ).toEqual({
      readable: true,
      fields: { name: label('Halo'), type: label('coffee'), roast: label('medium-dark') },
    })
  })

  it('is unreadable without a name, or when the model says so', () => {
    for (const a of [null, 'x', {}, { readable: false, name: label('X') }, { readable: true, abv: label('40') }]) {
      expect(toScanResult(a)).toEqual({ readable: false })
    }
  })
})

it('offers exactly the types the web form does', () => {
  expect(SCAN_TYPES).toEqual(BOTTLE_TYPES)
})
