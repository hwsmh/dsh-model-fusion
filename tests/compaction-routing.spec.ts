import { expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { installCompactionRouting } from '../src/host/compaction-routing.js'

const input = {
  owner: () => undefined,
  route: () => ({ provider: 'test-provider', model: 'test-model' }),
  epoch: () => 0,
} as unknown as Parameters<typeof installCompactionRouting>[1]

it('degrades to a no-op instead of throwing when the context already unwound', () => {
  const warn = vi.fn()
  const ctx = {
    inject: () => { throw new Error('cannot create effect on inactive context') },
    logger: { warn },
  } as unknown as Context

  // A disposed context must not take the whole Fusion runtime down: the runtime is
  // rebuilt on every later pre-step, so a throw here would wedge the session.
  const dispose = installCompactionRouting(ctx, input)
  expect(typeof dispose).toBe('function')
  expect(() => dispose()).not.toThrow()
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('compaction routing unavailable'))
})

it('still registers the route and releases it on dispose', () => {
  const registered: string[] = []
  const unregistered = vi.fn()
  const fiberDispose = vi.fn(() => { effectDisposer?.() })
  let effectDisposer: (() => void) | undefined
  const ctx = {
    inject: (_services: string[], callback: (child: unknown) => void) => {
      callback({
        get: () => ({ apiVersion: 1,
          register: (owner: string) => { registered.push(owner); return unregistered } }),
        effect: (execute: () => () => void) => { effectDisposer = execute(); return () => effectDisposer?.() },
      })
      return { dispose: fiberDispose }
    },
    logger: { warn: vi.fn() },
  } as unknown as Context

  const dispose = installCompactionRouting(ctx, input)
  expect(registered).toEqual(['dsh-model-fusion'])

  dispose()
  expect(fiberDispose).toHaveBeenCalledOnce()
  expect(unregistered).toHaveBeenCalledOnce()
})

it('skips registration when the host lacks a usable routing contract', () => {
  const ctx = {
    inject: (_services: string[], callback: (child: unknown) => void) => {
      callback({ get: () => ({ apiVersion: 2 }), effect: () => () => {} })
      return { dispose: () => {} }
    },
    logger: { warn: vi.fn() },
  } as unknown as Context

  const dispose = installCompactionRouting(ctx, input)
  expect(typeof dispose).toBe('function')
  expect(ctx.logger.warn).toHaveBeenCalledWith(expect.stringContaining('compaction routing unavailable'))
})

it('resolves the owning binding when the host asks about an Agent', () => {
  const owner = { binding: { taskId: 'task-1', profile: { digest: 'profile', lead: {}, worker: {} } }, role: 'lead' as const }
  const resolve = vi.fn()
  const ctx = {
    inject: (_services: string[], callback: (child: unknown) => void) => {
      callback({
        get: () => ({ apiVersion: 1, register: (_owner: string, resolver: (agent: Agent) => unknown) => { resolve.mockImplementation(resolver); return () => {} } }),
        effect: (execute: () => () => void) => execute(),
      })
      return { dispose: () => {} }
    },
    logger: { warn: vi.fn() },
  } as unknown as Context

  installCompactionRouting(ctx, { ...(input as object), owner: () => owner } as unknown as Parameters<typeof installCompactionRouting>[1])
  const snapshot = resolve({ id: 'agent-1' }) as { context: unknown; target: unknown } | undefined
  expect(snapshot?.context).toEqual({ provider: 'test-provider', model: 'test-model' })
  expect(snapshot?.target).toEqual({ provider: 'test-provider', model: 'test-model' })
})
