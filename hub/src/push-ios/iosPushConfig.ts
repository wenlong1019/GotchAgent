import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

import { APNS_PRODUCTION_HOST, APNS_SANDBOX_HOST } from './apnsClient'

/** GotchAgent requires an operator's own push service or a configured relay. */
export type IosPushConfig =
    | { mode: 'off'; reason: string }
    | { mode: 'relay'; relayUrl: string; source: 'configured' }
    | {
        mode: 'apns'
        keyP8: string
        keyP8Path: string
        keyId: string
        teamId: string
        bundleId: string
        env: 'production' | 'sandbox'
        host: string
    }

/** The slice of hub configuration iOS push cares about. */
export type IosPushSettings = {
    iosPushMode: string | null
    iosPushRelayUrl: string | null
    apnsKeyP8Path: string | null
    apnsKeyId: string | null
    apnsTeamId: string | null
    apnsBundleId: string | null
    apnsEnv: string | null
}

export function resolveIosPushConfig(settings: IosPushSettings): IosPushConfig {
    const relayUrl = settings.iosPushRelayUrl?.trim()
    const mode = settings.iosPushMode?.trim().toLowerCase() || (relayUrl ? 'relay' : 'off')
    if (mode === 'relay') {
        return relayUrl
            ? { mode, relayUrl, source: 'configured' }
            : { mode: 'off', reason: 'Set GOTCHAGENT_PUSH_RELAY_URL to enable the push relay' }
    }
    if (mode !== 'apns') return { mode: 'off', reason: 'iosPushMode=' + mode }

    const keyP8Path = (settings.apnsKeyP8Path?.trim() ?? '').replace(/^~/, homedir())
    const keyId = settings.apnsKeyId?.trim() ?? ''
    const teamId = settings.apnsTeamId?.trim() ?? ''
    const bundleId = settings.apnsBundleId?.trim() ?? ''

    const missing: string[] = []
    if (!keyP8Path) missing.push('apnsKeyP8Path (APNS_KEY_P8_PATH)')
    if (!keyId) missing.push('apnsKeyId (APNS_KEY_ID)')
    if (!teamId) missing.push('apnsTeamId (APNS_TEAM_ID)')
    if (!bundleId) missing.push('apnsBundleId (APNS_BUNDLE_ID)')
    if (missing.length > 0) {
        const reason = `iosPushMode=apns but missing ${missing.join(', ')}`
        console.warn(`[IosPush] ${reason}; iOS push disabled`)
        return { mode: 'off', reason }
    }

    let keyP8: string
    try {
        keyP8 = readFileSync(keyP8Path, 'utf8')
    } catch (e) {
        const reason = `cannot read apnsKeyP8Path (${keyP8Path}): ${e instanceof Error ? e.message : e}`
        console.warn(`[IosPush] ${reason}; iOS push disabled`)
        return { mode: 'off', reason }
    }

    const rawEnv = settings.apnsEnv?.trim().toLowerCase()
    const apnsEnv: 'production' | 'sandbox' = rawEnv === 'sandbox' ? 'sandbox' : 'production'

    return {
        mode: 'apns',
        keyP8,
        keyP8Path,
        keyId,
        teamId,
        bundleId,
        env: apnsEnv,
        host: apnsEnv === 'sandbox' ? APNS_SANDBOX_HOST : APNS_PRODUCTION_HOST
    }
}
