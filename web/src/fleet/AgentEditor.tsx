import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { FleetAgent, FleetCatalog, FleetEdit } from '@gotchagent/protocol/fleet'
import type { ApiClient } from '@/api/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTranslation } from '@/lib/use-translation'

type Props = {
    api: ApiClient
    machines: string[]
    labels: Record<string, string>
    catalog: FleetCatalog
    agent?: FleetCatalog['agents'][number]
    close: () => void
    refresh: () => void
}

const field = 'mt-1.5 h-11 w-full min-w-0 rounded-xl outline-none focus:ring-2 focus:ring-[var(--app-link)] border border-[var(--app-divider)] bg-[var(--app-bg)] px-3 text-sm text-[var(--app-fg)] disabled:opacity-60'
const identifier = '[a-zA-Z0-9][a-zA-Z0-9_\\-]{0,63}'

export function AgentEditor({ api, catalog, agent, machines, labels, close, refresh }: Props) {
    const { t } = useTranslation()
    const [revision] = useState(catalog.revision)
    const [machineId, setMachine] = useState(agent?.machineId ?? machines[0] ?? '')
    const [remove, setRemove] = useState(false)
    const bound = !!agent?.lastSessionId
    const names = useQuery({
        queryKey: ['fleet-profiles', api.getReadStateScope(), machineId],
        queryFn: () => api.fleetProfiles(machineId), enabled: !!machineId && !bound, retry: false
    })
    const save = useMutation({
        mutationFn: (edit: FleetEdit) => api.editFleetAgent(edit),
        onSuccess: () => { refresh(); close() },
        onError: refresh
    })
    const choices = [...new Set([machineId, ...machines].filter(Boolean))]
    const profiles = bound && agent ? [agent.profileId] : names.data?.profiles ?? []
    return <Dialog open onOpenChange={open => { if (!open && !save.isPending) close() }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl p-6">
            <DialogHeader>
                <DialogTitle>{t(remove ? 'fleet.remove' : agent ? 'fleet.edit' : 'fleet.add')}</DialogTitle>
                <DialogDescription>{t(remove ? 'fleet.confirm' : bound ? 'fleet.bound' : 'fleet.hint')}</DialogDescription>
            </DialogHeader>
            <form className="mt-5 space-y-4 text-sm" onSubmit={event => {
                event.preventDefault()
                if (remove && agent) return save.mutate({ action: 'remove', id: agent.id, revision })
                const form = new FormData(event.currentTarget)
                const value = (key: string) => String(form.get(key) ?? '').trim()
                const id = agent?.id ?? value('id')
                const draft: FleetAgent = {
                    id, name: value('name') || id, namespace: 'default', machineId,
                    cwd: bound ? agent!.cwd : value('cwd'),
                    profileId: bound ? agent!.profileId : value('profileId'),
                    tmux: bound ? agent!.tmux : value('tmux') || id,
                    model: bound ? agent!.model : value('model') || undefined
                }
                save.mutate({ action: agent ? 'edit' : 'create', agent: draft, revision })
            }}>
                {!remove && <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label>Agent ID<input className={field} name="id" required pattern={identifier} defaultValue={agent?.id} disabled={!!agent} placeholder="workspace" /></label>
                        <label>{t('fleet.name')}<input className={field} name="name" maxLength={100} defaultValue={agent?.name} placeholder="Agent ID" /></label>
                    </div>
                    <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2" disabled={bound}>
                        <label>{t('fleet.machine')}<select className={field} required value={machineId} onChange={e => setMachine(e.target.value)}>
                            {choices.map(id => <option key={id} value={id}>{labels[id] || id}</option>)}
                        </select></label>
                        <label>{t('fleet.profile')}<select className={field} required name="profileId" key={machineId + profiles.join(',')} defaultValue={agent?.profileId ?? 'default'}>
                            {profiles.map(profile => <option key={profile}>{profile}</option>)}
                        </select></label>
                        <label className="sm:col-span-2">{t('fleet.path')}<input className={field} required pattern="/.*" name="cwd" defaultValue={agent?.cwd} placeholder="/home/user/projects" /></label>
                        <label>{t('fleet.tmux')}<input className={field} pattern={identifier} name="tmux" defaultValue={agent?.tmux} placeholder="Agent ID" /></label>
                        <label>{t('fleet.model')}<input className={field} name="model" defaultValue={agent?.model} maxLength={128} /></label>
                    </fieldset>
                </>}
                {!remove && !machines.includes(machineId) && <p>{t('fleet.offline')}</p>}
                {!remove && names.isLoading && <p role="status">{t('loading')}</p>}
                {!remove && !bound && names.isSuccess && !profiles.length && <p role="status">{t('fleet.noProfiles')}</p>}
                {(save.error || (!remove && names.error)) && <p role="alert" className="text-red-600">{(save.error ?? names.error)?.message}</p>}
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {agent && !remove && <button className="mr-auto min-h-10 text-red-600 dark:text-red-300" type="button" disabled={save.isPending} onClick={() => setRemove(true)}>{t('fleet.remove')}</button>}
                    <Button variant="outline" type="button" onClick={close} disabled={save.isPending}>{t('button.cancel')}</Button>
                    <Button type="submit" variant={remove ? 'destructive' : 'default'} disabled={save.isPending || (!remove && (!profiles.length || !machines.includes(machineId)))}>
                        {t(remove ? 'fleet.remove' : 'button.save')}
                    </Button>
                </div>
            </form>
        </DialogContent>
    </Dialog>
}
