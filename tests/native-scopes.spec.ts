import { describe, expect, it } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { TaskId } from '../src/contracts.js'
import { NativeFusionScopes } from '../src/host/native-scopes.js'
import { completeProfile } from '../src/profile/resolve.js'

const prompts = { lead: 'Lead', worker: 'Worker', compact: 'Checkpoint' }
const profile = completeProfile({ id: 'fusion-auto', version: 'faithful-v1', enabled: true,
  lead: { provider: 'configured', model: 'lead' }, worker: { provider: 'configured', model: 'worker' } }, prompts)

function agent(): Agent {
  const dispose = () => {}
  return {
    id: 'lead-1',
    status: 'idle',
    ctx: {
      tools: { guard: () => dispose, restrict: () => dispose },
      on: () => dispose,
      systemPrompt: { section: () => dispose },
    },
  } as unknown as Agent
}

describe('NativeFusionScopes.install tool order', () => {
  it('runs installTools before refreshTools', () => {
    const order: string[] = []
    const scopes = new NativeFusionScopes({
      canRequest: () => undefined,
      canExecute: () => undefined,
      beforeRequest: () => {},
      installTools: () => {
        order.push('installTools')
        return [() => {}]
      },
      readOnlyTools: () => {
        order.push('refreshTools')
        return ['fusion_delegate', 'fusion_explore']
      },
    })
    scopes.install(agent(), {
      schemaVersion: 1, sessionId: 'lead-1', taskId: TaskId('task-1'), selected: true, profile, prompts,
    }, 'lead')
    expect(order).toEqual(['installTools', 'refreshTools'])
  })
})

describe('NativeFusionScopes pre-step gate', () => {
  const dispose = () => {}
  function fixture(role: 'lead' | 'worker', reason: string | undefined) {
    const handlers = new Map<string, (payload: unknown, next: () => Promise<unknown>) => Promise<unknown>>()
    const fake = {
      id: `${role}-1`,
      status: 'idle',
      ctx: {
        tools: { guard: () => dispose, restrict: () => dispose, get: () => undefined },
        on: (name: string, handler: (payload: unknown, next: () => Promise<unknown>) => Promise<unknown>) => {
          handlers.set(name, handler)
          return dispose
        },
        systemPrompt: { section: () => dispose },
      },
    } as unknown as Agent
    const scopes = new NativeFusionScopes({
      canRequest: () => reason,
      canExecute: () => undefined,
      beforeRequest: () => {},
      installTools: () => [dispose],
      readOnlyTools: () => ['fusion_delegate'],
    })
    scopes.install(fake, {
      schemaVersion: 1, sessionId: `${role}-1`, taskId: TaskId('task-1'), selected: true, profile, prompts,
    }, role)
    const gate = handlers.get('agent/pre-step')
    if (!gate) throw new Error('pre-step gate was not installed')
    return { gate, fake }
  }
  const entry = (agent: Agent, kind = 'enter') => [
    { agent, signal: { throwIfAborted: () => {} } }, async () => ({ kind, messages: [] }),
  ] as const

  it('names the paused gate instead of rejecting a Lead step silently', async () => {
    const { gate, fake } = fixture('lead', 'Fusion execution is gated: RECOVERING')
    const [payload, next] = entry(fake)
    await expect(gate(payload, next)).rejects.toThrow(/RECOVERING/)
    await expect(gate(payload, next)).rejects.toThrow(/fusion recover/)
  })

  it('keeps the quiet rejection for a Worker the Lead controls', async () => {
    const { gate, fake } = fixture('worker', 'Fusion execution is gated: RECOVERING')
    const [payload, next] = entry(fake)
    await expect(gate(payload, next)).resolves.toEqual({ kind: 'reject' })
  })

  it('enters the step when no gate blocks it', async () => {
    const { gate, fake } = fixture('lead', undefined)
    const [payload, next] = entry(fake)
    await expect(gate(payload, next)).resolves.toMatchObject({ kind: 'enter' })
  })
})
