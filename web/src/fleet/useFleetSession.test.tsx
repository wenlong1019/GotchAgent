import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { FleetStatus } from '@gotchagent/protocol/fleet'
import type { ApiClient } from '@/api/client'
import { useFleetSession } from './useFleetSession'

const navigate = vi.hoisted(() => vi.fn())
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }))

afterEach(() => {
    cleanup()
    navigate.mockClear()
})

const active: FleetStatus = {
    runtimeId: 'runtime', sessionId: 'first', threadId: 'thread',
    version: 1, ready: true, history: ['first']
}

function renderSession(fleet?: string) {
    const client = new QueryClient()
    const fleetAction = vi.fn<ApiClient['fleetAction']>().mockResolvedValue(active)
    const api = { fleetAction, getReadStateScope: () => 'scope' }
    const { result } = renderHook(() => useFleetSession(api, fleet, 'first'), {
        wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={client}>{children}</QueryClientProvider>
        )
    })
    return { result, fleetAction }
}

it('leaves history pages independent of the pane', () => {
    const { result, fleetAction } = renderSession()
    expect(result.current).toBeUndefined()
    expect(fleetAction).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
})

it('blocks a stale send and follows the new session after a terminal switch', async () => {
    const { result, fleetAction } = renderSession('docs')
    await waitFor(() => expect(result.current?.ready).toBe(true))
    const session = result.current
    if (!session?.ready) throw new Error('Expected a connected session')
    expect(await session.canSend()).toBe(true)

    fleetAction.mockResolvedValue({ ...active, sessionId: 'second', version: 2 })
    expect(await session.canSend()).toBe(false)
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({
        to: '/sessions/$sessionId', params: { sessionId: 'second' },
        search: { fleet: 'docs' }, replace: true
    }))
})
