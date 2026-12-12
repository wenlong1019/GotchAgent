import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import type { FleetCatalog } from '@gotchagent/protocol/fleet'
import type { ApiClient } from '@/api/client'
import { ArrowRightIcon, MessageIcon, PlusIcon, RefreshIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { getSessionTitle, hasSessionTitleSignal } from '@/lib/sessionTitle'
import { useTranslation } from '@/lib/use-translation'
import type { SessionSummary } from '@/types/api'
import { AgentEditor } from './AgentEditor'
import './fleet.css'

type Agent = FleetCatalog['agents'][number]
type Fleet = ReturnType<typeof useAgentCatalog>
type Props = { fleet: Fleet; labels: Record<string, string>; machines: string[] }

export function useAgentCatalog(api: ApiClient | null) {
    const navigate = useNavigate()
    const cache = useQueryClient()
    const scope = api?.getReadStateScope()
    const catalog = useQuery({
        queryKey: ['fleet', scope],
        queryFn: () => api!.fleetAgents(),
        enabled: !!api,
        retry: false,
        refetchInterval: 60_000
    })
    const open = useMutation({
        mutationFn: (id: string) => api!.fleetAction(id, { action: 'open' }),
        onSuccess: async (state, id) => {
            // A pane may have switched threads while the user was away.
            if (!state.manual) cache.setQueryData(['fleet-follow', scope, id], state)
            await navigate({
                to: '/sessions/$sessionId', params: { sessionId: state.sessionId },
                search: state.manual ? {} : { fleet: id }, resetScroll: false
            })
            void catalog.refetch()
        }
    })
    return { catalog, open, api }
}

function PromptIcon() {
    return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="m5 6 6 6-6 6m8 0h6" />
    </svg>
}

function AgentIcon({ busy }: { busy: boolean }) {
    return <span className="fleet-agent-icon">{busy ? <RefreshIcon className="size-4 motion-safe:animate-spin" /> : <PromptIcon />}</span>
}

export function FleetAgents({ fleet, machines, labels, selected }: Props & { selected?: string }) {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const [editor, setEditor] = useState<{ agent?: Agent }>()
    const [collapsed, setCollapsed] = useState(false)
    const { catalog, open, api } = fleet
    const data = catalog.data
    const rows = data?.agents ?? []
    const groups = new Map<string, Agent[]>()
    for (const agent of rows) {
        const group = groups.get(agent.machineId) ?? []
        group.push(agent)
        groups.set(agent.machineId, group)
    }
    const error = open.error ?? catalog.error
    return <section className="fleet-panel">
        <div className="fleet-brand">
            <button type="button" className="flex min-w-0 items-center gap-2.5" onClick={() => navigate({ to: '/sessions' })}>
                <img width="30" height="30" alt="" src={import.meta.env.BASE_URL + 'icon.svg'} />
                <span className="truncate text-lg font-semibold tracking-tight">GotchAgent</span>
            </button>
            {data?.editable && <button type="button" aria-label={t('fleet.add')} title={t('fleet.add')}
                className="fleet-action fleet-add" onClick={() => setEditor({})}><PlusIcon className="size-5" /></button>}
        </div>
        {data?.available && <p className="mx-2 mb-2 text-xs text-[var(--app-link)]">
            {t('fleet.available')} {data.available} · <code>gotchagent update</code>
        </p>}
        {rows.length > 0 && <>
            <button type="button" className="fleet-section-toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>
                {t('fleet.agents')} <span>{rows.length}</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
                    className={collapsed ? 'ml-auto -rotate-90' : 'ml-auto'} aria-hidden="true"><path d="m3 6 5 5 5-5" /></svg>
            </button>
            {!collapsed && <div className="fleet-groups">
                {[...groups].map(([machine, agents]) => {
                    const online = machines.includes(machine)
                    const status = t(online ? 'fleet.online' : 'fleet.disconnected')
                    return <div key={machine}>
                        <div className="fleet-host">
                            <span className="fleet-status" data-online={online} />
                            <span className="truncate">{labels[machine] || machine}</span>
                            <span className="ml-auto shrink-0">{status}</span>
                        </div>
                        {agents.map(row => {
                            const busy = open.isPending && open.variables === row.id
                            return <div key={row.id} className="fleet-agent" data-selected={selected === row.id}>
                                <button type="button" data-agent-id={row.id} title={row.cwd} aria-busy={busy}
                                    disabled={!online || open.isPending} onClick={() => open.mutate(row.id)}>
                                    <AgentIcon busy={busy} />
                                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                                    <code className="max-w-[38%] truncate text-xs text-[var(--app-hint)]">
                                        {busy ? t('fleet.connecting') : row.tmux}
                                    </code>
                                </button>
                                {data?.editable && <button type="button" className="fleet-action"
                                    aria-label={t('fleet.edit') + ' ' + row.name} title={t('fleet.edit')} onClick={() => setEditor({ agent: row })}>
                                    <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
                                        {[3, 9, 15].map(x => <circle key={x} cx={x} cy="9" r="1.5" />)}
                                    </svg>
                                </button>}
                            </div>
                        })}
                    </div>
                })}
            </div>}
        </>}
        {error && <p role="alert" className="mx-2 my-1 text-sm text-red-600 dark:text-red-300">
            {error.message} <button className="underline" onClick={() => { open.reset(); void catalog.refetch() }}>{t('fleet.refresh')}</button>
        </p>}
        {editor && api && data?.editable && <AgentEditor api={api} labels={labels} machines={machines} catalog={data}
            agent={editor.agent} close={() => setEditor(undefined)} refresh={() => void catalog.refetch()} />}
    </section>
}

type WorkspaceProps = Props & {
    sessions: SessionSummary[]
    onSelect: (id: string) => void
    onNew: () => void
}

export function WorkspaceHome({ fleet, machines, labels, sessions, onSelect, onNew }: WorkspaceProps) {
    const { t, locale } = useTranslation()
    const { catalog, open } = fleet
    const agents = catalog.data?.agents ?? []
    const recent = sessions.filter(session => session.metadata?.lifecycleState !== 'archived').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5)
    const time = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    return <main className="fleet-workspace">
        <div className="fleet-overview">
            <header className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-semibold tracking-tight">{t('fleet.workspace')}</h1>
                    <div className="mt-2 flex items-center gap-2 text-sm text-[var(--app-hint)]">
                        <span className="fleet-status" data-online={machines.length > 0} />
                        {t('fleet.nodes', { count: machines.length })}
                        <span aria-hidden="true">·</span>
                        <span>{t('fleet.agents')} {agents.length}</span>
                    </div>
                </div>
                <Button type="button" onClick={onNew} className="gap-2">
                    <PlusIcon />{t('sessions.new')}
                </Button>
            </header>
            <section>
                <h2>{t('fleet.launch')}</h2>
                {catalog.isLoading ? <p role="status">{t('loading')}</p> : agents.length ? (
                    <div className="fleet-cards">
                        {agents.map(row => {
                            const busy = open.isPending && open.variables === row.id
                            const online = machines.includes(row.machineId)
                            return <button type="button" key={row.id} disabled={!online || open.isPending}
                                aria-busy={busy} className="fleet-card" onClick={() => open.mutate(row.id)}>
                                <div className="flex items-center gap-3">
                                    <AgentIcon busy={busy} />
                                    <strong className="truncate font-semibold">{row.name}</strong>
                                    <ArrowRightIcon className="ml-auto size-4 shrink-0 text-[var(--app-hint)]" />
                                </div>
                                <code className="block truncate text-xs" title={row.cwd}>{row.cwd}</code>
                                <div className="flex items-center gap-2 text-xs">
                                    <span className="fleet-status" data-online={online} />
                                    <span className="truncate">{busy ? t('fleet.connecting') : online ? labels[row.machineId] || row.machineId : t('fleet.disconnected')}</span>
                                    <span aria-hidden="true">·</span><span className="truncate">{row.profileId}</span>
                                </div>
                            </button>
                        })}
                    </div>
                ) : <div className="fleet-empty">
                    <PromptIcon />
                    <p>{t(!machines.length ? 'fleet.offline' : catalog.data?.editable ? 'fleet.empty' : 'fleet.readOnly')}</p>
                    {!machines.length && <code>gotchagent start</code>}
                </div>}
            </section>
            {recent.length > 0 && <section>
                <h2>{t('fleet.recent')}</h2>
                <div className="fleet-recent">
                    {recent.map(session => <button type="button" key={session.id} onClick={() => onSelect(session.id)}>
                        <MessageIcon className="size-4 shrink-0 text-[var(--app-hint)]" />
                        <span className="min-w-0 flex-1 truncate">{getSessionTitle(session)}</span>
                        {!hasSessionTitleSignal(session) && session.metadata?.path && (
                            <code className="text-xs text-[var(--app-hint)]">{session.id.slice(0, 8)}</code>
                        )}
                        {session.active && (session.pendingRequestsCount > 0 || session.thinking) && (
                            <span className="text-xs font-medium text-[var(--app-link)]">
                                {t(session.pendingRequestsCount > 0 ? 'session.item.pending' : 'session.item.thinking')}
                            </span>
                        )}
                        <time className="shrink-0 text-xs text-[var(--app-hint)]">{time.format(session.updatedAt)}</time>
                    </button>)}
                </div>
            </section>}
        </div>
    </main>
}
