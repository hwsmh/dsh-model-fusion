import { expect, it } from 'vitest'
import { requireRestoredRuntime } from '../src/dsh-model-fusion.js'

it('fails loudly instead of rejecting the step silently when the runtime cannot be restored', async () => {
  const failures = new Map<string, string>()
  const error = new Error('cannot create effect on inactive context')

  // A silent `{ kind: 'reject' }` ends the turn as `blocked` with no reply and no
  // error, which is why the session looked dead: the user got nothing to act on.
  await expect(requireRestoredRuntime('session-1', async () => { throw error }, failures))
    .rejects.toThrow(/cannot create effect on inactive context/)
  expect(failures.get('session-1')).toBe('cannot create effect on inactive context')
})

it('tells the user what restores the session', async () => {
  const failures = new Map<string, string>()
  const thrown = await requireRestoredRuntime('session-1', async () => { throw new Error('boom') }, failures)
    .then(() => undefined, (error: unknown) => error as Error)
  expect(thrown?.message).toContain('/ ') // bilingual host text carries both languages
  expect(thrown?.message).toContain('已完成的代码改动')
  expect(thrown?.message).toContain('restart DSH')
})

it('clears a recorded failure once the runtime restores', async () => {
  const failures = new Map<string, string>([['session-1', 'previous failure']])
  await expect(requireRestoredRuntime('session-1', async () => 'runtime', failures)).resolves.toBeUndefined()
  expect(failures.has('session-1')).toBe(false)
})
