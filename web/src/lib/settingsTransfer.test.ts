import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { CHAT_SHORTCUTS_STORAGE_KEY, DEFAULT_CHAT_SHORTCUTS } from './chatShortcuts'
import { exportSettings, importSettings, SETTINGS_STORAGE_KEYS } from './settingsTransfer'

/**
 * `gotchagent*` literals in storage code that are NOT settings: data, drafts, history,
 * per-session/per-path UI state, last-used values, dismissals, device-bound
 * state, credentials, trust grants, and event names.
 */
const NOT_SETTINGS_KEYS = new Set([
    // Credentials, hub, device-bound state
    'gotchagent_access_token::',
    'gotchagent_passkey_session::',
    'gotchagent_hub_url',
    'gotchagent.push.disabled',
    'gotchagent.push.vapidKey',
    'gotchagent-sidebar-width',
    // Trust grant: an imported file must not be able to allow link schemes
    'gotchagent-allowed-schemes',
    // Data, drafts, history, last-used values
    'gotchagent.codexImportedSessions',
    'gotchagent.sessionReadState.v1:',
    'gotchagent.scratchlist.v1.',
    'gotchagent-recent-skills',
    'gotchagent:recentPaths',
    'gotchagent:lastMachineId',
    'gotchagent:newSession:agent',
    'gotchagent:newSession:yolo',
    'gotchagent:newSession:launchSettings:v1',
    'gotchagent-share-transfers',
    'gotchagent:composer-drafts',
    'gotchagent:ask-user-question-drafts',
    'gotchagent:new-session-form-draft',
    'gotchagent:queued-edit-recovery',
    'gotchagent:message-window:v2:',
    // Transient UI state and filters
    'gotchagent.closed-projects.v1:',
    'gotchagent.open-session-groups.v1:',
    'gotchagent.dissolve-unconfirmed.v1:',
    'gotchagent-dir-scroll-',
    'gotchagent-dir-expanded-',
    'gotchagent-file-candidate',
    'gotchagent-files-tab',
    'gotchagent-mention-inactive-collapsed',
    'gotchagent-session-list-machine-filter',
    'gotchagent.scratchlist-collapsed.v1.',
    // Onboarding and dismissals
    'gotchagent.fue.v1.',
    'gotchagent.fue.v1.scratchlist-toggle',
    'gotchagent-voice-context-notice',
    'gotchagent.scratchlist.v2.banner-dismissed.',
    'gotchagent.scratchlist.v2.migrated.',
    // The pairing URL literal gotchagent://bind is captured up to the colon.
    'gotchagent:',
    // Not storage keys: event names and the export file format tag
    'gotchagent-web-settings',
    'gotchagent-chat-shortcuts-change',
    'gotchagent-color-theme-change',
    'gotchagent-composer-toolbar-layout-change',
    'gotchagent-session-preview-limit-changed',
    'gotchagent-tool-card-display-mode-change',
    'gotchagent-transcription-providers-refresh',
    'gotchagent-voice-backends-refresh',
    'gotchagent-voice-input-change',
    'gotchagent.push.subscriptionChanged',
    'gotchagent.sessionReadState.changed',
    'gotchagent:codex-imported-sessions-updated',
])

function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(path)
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : []
    })
}

describe('SETTINGS_STORAGE_KEYS', () => {
    it('classifies every gotchagent storage key as setting or not', () => {
        const roots = [resolve(__dirname, '..'), resolve(__dirname, '../../../shared/src')]
        const found = new Set<string>()
        for (const file of roots.flatMap(sourceFiles)) {
            const source = readFileSync(file, 'utf8')
            if (!/localStorage|STORAGE_KEY/.test(source)) continue
            for (const match of source.matchAll(/['"`](gotchagent[-._:][\w.:-]*)/g)) found.add(match[1])
        }
        const settings = new Set(SETTINGS_STORAGE_KEYS)
        const unclassified = [...found].filter((key) => !settings.has(key) && !NOT_SETTINGS_KEYS.has(key))
        expect(unclassified, 'Add new keys to SETTINGS_STORAGE_KEYS (settingsTransfer.ts) or NOT_SETTINGS_KEYS (this file)').toEqual([])
        expect(SETTINGS_STORAGE_KEYS.filter((key) => NOT_SETTINGS_KEYS.has(key))).toEqual([])
        expect(SETTINGS_STORAGE_KEYS.filter((key) => !found.has(key)), 'Stale settings keys').toEqual([])
    })
})

describe('settings export/import', () => {
    beforeEach(() => localStorage.clear())

    it('round-trips settings and ignores everything else', () => {
        localStorage.setItem('gotchagent-appearance', 'dark')
        localStorage.setItem('gotchagent-machine-labels', '{"m1":"Laptop"}')
        localStorage.setItem('gotchagent_access_token::https://hub', 'secret')
        localStorage.setItem('gotchagent_passkey_session::https://hub', 'secret')
        const file = exportSettings()
        expect(file.settings).toEqual({ 'gotchagent-appearance': 'dark', 'gotchagent-machine-labels': '{"m1":"Laptop"}' })

        localStorage.clear()
        localStorage.setItem('gotchagent-font-scale', '1.2')
        localStorage.setItem('gotchagent-tool-grouping-mode', 'classified') // legacy fallback must not survive import
        expect(importSettings(JSON.stringify({
            ...file,
            settings: { ...file.settings, 'gotchagent_hub_url': 'https://evil', 'gotchagent-lang': 42 },
        }))).toBe(2)
        expect(localStorage.getItem('gotchagent-appearance')).toBe('dark')
        expect(localStorage.getItem('gotchagent-machine-labels')).toBe('{"m1":"Laptop"}')
        expect(localStorage.getItem('gotchagent-font-scale')).toBeNull()
        expect(localStorage.getItem('gotchagent-tool-grouping-mode')).toBeNull()
        expect(localStorage.getItem('gotchagent_hub_url')).toBeNull()
        expect(localStorage.getItem('gotchagent-lang')).toBeNull()
    })

    it('rejects files that are not settings exports without touching storage', () => {
        localStorage.setItem('gotchagent-appearance', 'dark')
        expect(() => importSettings('{"settings":{}}')).toThrow()
        expect(() => importSettings('{"format":"gotchagent-web-settings","version":1,"settings":[]}')).toThrow()
        expect(() => importSettings('{"format":"gotchagent-web-settings","version":2,"settings":{}}')).toThrow()
        expect(() => importSettings('not json')).toThrow()
        expect(localStorage.getItem('gotchagent-appearance')).toBe('dark')
    })

    it('round-trips custom chat shortcuts', () => {
        const shortcuts = JSON.stringify({ ...DEFAULT_CHAT_SHORTCUTS, permission: null, effort: 'shift+Tab' })
        localStorage.setItem(CHAT_SHORTCUTS_STORAGE_KEY, shortcuts)
        const file = exportSettings()
        expect(file.settings[CHAT_SHORTCUTS_STORAGE_KEY]).toBe(shortcuts)

        localStorage.clear()
        expect(importSettings(JSON.stringify(file))).toBe(1)
        expect(localStorage.getItem(CHAT_SHORTCUTS_STORAGE_KEY)).toBe(shortcuts)
    })
})
