import { useEffect } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ApiClient } from '@/api/client'

type FleetApi = Pick<ApiClient, 'fleetAction' | 'getReadStateScope'>

// Only pages opened through an Agent follow its pane. Ordinary history links
// stay on their selected session, even when the same pane switches threads.
export function useFleetSession(api: FleetApi | null, fleet: string | undefined, sessionId: string) {
    const navigate = useNavigate()
    const query = useQuery({
        queryKey: ['fleet-follow', api?.getReadStateScope(), fleet],
        queryFn: api && fleet ? () => api.fleetAction(fleet, { action: 'status' }) : skipToken,
        refetchInterval: 1000,
        retry: false
    })
    const state = query.data
    useEffect(() => {
        if (fleet && !query.isError && state?.ready && state.sessionId !== sessionId) {
            void navigate({ to: '/sessions/$sessionId', params: { sessionId: state.sessionId }, search: { fleet }, replace: true })
        }
    }, [fleet, query.isError, state, sessionId, navigate])

    if (!api || !fleet) return
    if (!state?.ready || state.sessionId !== sessionId || query.isError) {
        return {
            ready: false as const,
            error: query.error?.message,
            async reconnect() {
                await api.fleetAction(fleet, { action: 'open' })
                await query.refetch()
            }
        }
    }

    return {
        ready: true as const,
        history: state.history,
        async switchSession(target?: string) {
            const shared = { sessionId, runtimeId: state.runtimeId, version: state.version }
            await api.fleetAction(fleet, target ? { action: 'resume', target, ...shared } : { action: 'new', ...shared })
            await query.refetch()
        },
        async canSend() {
            // A terminal switch can happen between the last poll and Send.
            const live = await api.fleetAction(fleet, { action: 'status' })
            if (live.ready && live.sessionId === sessionId && live.runtimeId === state.runtimeId && live.version === state.version) {
                return true
            }
            await query.refetch()
            return false
        }
    }
}
