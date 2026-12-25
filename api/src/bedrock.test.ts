import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.hoisted(() => vi.fn())
vi.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: class {
    send = send
  },
  InvokeModelCommand: class {
    constructor(public input: { modelId: string; body: string }) {}
  },
}))

const HAIKU_4_5 = 'us.anthropic.claude-haiku-4-5-20251001-v1:0'
const HAIKU_5_5 = 'us.anthropic.claude-haiku-5-5'

/** The module as deployed with a given model: it reads the id on load. */
async function load(modelId: string) {
  vi.resetModules()
  vi.stubEnv('HAIKU_MODEL_ID', modelId)
  return import('./bedrock')
}

const input = { targetName: 'Lagavulin 16', candidates: [], highlights: [] }

function reply(body: unknown) {
  send.mockResolvedValueOnce({ body: new TextEncoder().encode(JSON.stringify(body)) })
}

beforeEach(() => send.mockReset())

describe('askHaiku (via narrate)', () => {
  it.each([
    [HAIKU_4_5, {}],
    [HAIKU_5_5, { effort: 'low' }],
  ])('sends %s only what it accepts', async (model, outputConfig) => {
    const { narrate } = await load(model)
    reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ardbeg.' }] })
    await narrate(input)
    const { modelId, body } = send.mock.calls[0][0].input
    expect(modelId).toBe(model)
    const sent = JSON.parse(body)
    for (const key of ['temperature', 'top_p', 'top_k', 'thinking']) {
      expect(sent).not.toHaveProperty(key)
    }
    expect(sent.output_config).toEqual(outputConfig)
  })

  it('reads the text past a leading thinking block', async () => {
    const { narrate } = await load(HAIKU_5_5)
    reply({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '', signature: 's' },
        { type: 'text', text: ' Ardbeg next. ' },
      ],
    })
    expect(await narrate(input)).toBe('Ardbeg next.')
  })

  it('throws on a refusal or a cut-off answer, so callers degrade', async () => {
    const { narrate } = await load(HAIKU_4_5)
    reply({ stop_reason: 'refusal', content: [] })
    await expect(narrate(input)).rejects.toThrow('refusal')
    reply({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Ardb' }] })
    await expect(narrate(input)).rejects.toThrow('max_tokens')
  })
})

describe('readLabel', () => {
  it('sends the photo with a schema and returns the parsed answer', async () => {
    const { readLabel } = await load(HAIKU_4_5)
    reply({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"readable":false}' }] })
    expect(await readLabel('/9j/AA==')).toEqual({ readable: false })
    const sent = JSON.parse(send.mock.calls[0][0].input.body)
    expect(sent.messages[0].content[0]).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/jpeg', data: '/9j/AA==' },
    })
    expect(sent.output_config).toMatchObject({ format: { type: 'json_schema' } })
  })
})
