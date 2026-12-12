import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { ApiClient } from '@/api/client'

export function FleetAgents({ api, labels }: { api: ApiClient | null; labels: Record<string, string> }) {
    const navigate = useNavigate()
    const [opening, setOpening] = useState('')
    const catalog = useQuery({ queryKey: ['fleet', api?.getReadStateScope()], queryFn: () => api!.fleetAgents(), enabled: !!api })
    const open = useMutation({ mutationFn: async (id: string) => {
        setOpening(id)
        const state = await api!.fleetAction(id, { action: 'open' })
        await navigate({ to: '/sessions/$sessionId', params: { sessionId: state.sessionId }, search: state.manual ? {} : { fleet: id } })
    }, onSettled: () => setOpening('') })
    if (!catalog.data?.agents.length && !catalog.error) return null
    const rows = catalog.data?.agents ?? []
    return <section className="shrink-0 border-b border-[var(--app-divider)] px-4 py-3">
        <h2 className="text-sm font-semibold">PaneFleet</h2>
        {[...new Set(rows.map(row => row.machineId))].map(machine => <div key={machine} className="mt-2">
            <p className="text-xs text-[var(--app-hint)]">{labels[machine] ?? machine}</p>
            {rows.filter(row => row.machineId === machine).map(row => <button key={row.id} type="button"
                disabled={!!opening} onClick={() => open.mutate(row.id)}
                className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left hover:bg-[var(--app-subtle-bg)]">
                <strong className="text-sm">{row.name}</strong>
                <code className="text-xs text-[var(--app-hint)]">{opening === row.id ? 'Connecting…' : row.tmux + ':0.0'}</code>
            </button>)}
        </div>)}
        {(open.error || catalog.error) && <p role="alert" className="mt-2 text-sm text-red-600">{(open.error ?? catalog.error)?.message}</p>}
    </section>
}
