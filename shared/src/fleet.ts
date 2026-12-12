import { z } from 'zod'

export const FleetId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/)
export const FleetAgent = z.object({
    id: FleetId, name: z.string().min(1).max(100), machineId: z.string().min(1),
    namespace: z.string().min(1), cwd: z.string().startsWith('/'),
    profileId: FleetId, tmux: FleetId, model: z.string().min(1).optional()
})
export type FleetAgent = z.infer<typeof FleetAgent>
export const FleetAction = z.discriminatedUnion('action', [
    z.object({ action: z.literal('open') }), z.object({ action: z.literal('status') }),
    z.object({ action: z.literal('new'), runtimeId: z.string(), version: z.number().int(), sessionId: z.string() }),
    z.object({ action: z.literal('resume'), runtimeId: z.string(), version: z.number().int(), sessionId: z.string(), target: z.string() })
])
export type FleetAction = z.infer<typeof FleetAction>
export const FleetRequest = z.object({ agent: FleetAgent, initialId: z.string().uuid(), intent: FleetAction })
export const FleetStatus = z.object({
    runtimeId: z.string(), sessionId: z.string(), threadId: z.string(), version: z.number().int(),
    manual: z.boolean().optional(), ready: z.boolean(), history: z.array(z.string())
})
export type FleetStatus = z.infer<typeof FleetStatus>

export const FleetProfileQuery = z.object({
    kind: z.literal('profiles'), directory: z.string().startsWith('/').optional()
})
export const FleetProfileNames = z.object({ profiles: z.array(FleetId) })
export const FleetEdit = z.discriminatedUnion('action', [
    z.object({ action: z.literal('remove'), id: FleetId, revision: z.string() }),
    z.object({ action: z.enum(['create', 'edit']), agent: FleetAgent.strict(), revision: z.string() })
])
export type FleetEdit = z.infer<typeof FleetEdit>
export type FleetCatalog = {
    agents: (FleetAgent & { lastSessionId?: string; history: string[] })[]
    revision: string
    editable: boolean
    version: string
    available?: string
}
