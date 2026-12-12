import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureOpencodeConfig } from './opencodeConfig'
import { getOpencodeNativeToolInstruction, getTitleInstruction, TITLE_INSTRUCTION } from './systemPrompt'

describe('OpenCode local GotchAgent instructions', () => {
    let configDirectory: string | null = null

    afterEach(async () => {
        if (configDirectory) {
            await rm(configDirectory, { recursive: true, force: true })
            configDirectory = null
        }
    })

    it('writes the skill lookup instruction into the configured system prompt', async () => {
        configDirectory = await mkdtemp(join(tmpdir(), 'gotchagent-opencode-prompt-'))
        const { instructionsPath } = ensureOpencodeConfig(
            configDirectory,
            { command: 'gotchagent', args: ['mcp'] },
            getTitleInstruction({})
        )

        const instructions = await readFile(instructionsPath, 'utf8')
        expect(instructions).toContain('$name')
        expect(instructions).toContain('skill_lookup')
        expect(instructions).toContain('gotchagent job run')
        expect(instructions).toContain(TITLE_INSTRUCTION.trim())
    })
})

describe('OpenCode ACP title and peer instructions', () => {
    afterEach(() => {
        vi.unstubAllEnvs()
        vi.resetModules()
    })

    it.each([false, true])('keeps change_title available when peer tools are disabled=%s', async (disabled) => {
        vi.stubEnv('GOTCHAGENT_DISABLE_PEER_TOOLS', disabled ? '1' : '')
        vi.resetModules()
        const { TITLE_INSTRUCTION, OPENCODE_NATIVE_TOOL_INSTRUCTION } = await import('./systemPrompt')

        for (const prompt of [TITLE_INSTRUCTION, OPENCODE_NATIVE_TOOL_INSTRUCTION]) {
            expect(prompt).toContain('gotchagent_change_title')
            expect(prompt).toContain('skill_lookup')
            if (disabled) {
                expect(prompt).not.toContain('gotchagent_inspect_peer')
            } else {
                expect(prompt).toContain('gotchagent_inspect_peer')
            }
        }
    })
})

describe('OpenCode media tool discovery', () => {
    it('keeps media delivery out of the local and ACP prompt injections', async () => {
        const dir = await mkdtemp(join(tmpdir(), 'gotchagent-opencode-display-'))
        try {
            const { instructionsPath } = ensureOpencodeConfig(dir, { command: 'gotchagent', args: ['mcp'] }, getTitleInstruction({}))
            for (const prompt of [await readFile(instructionsPath, 'utf8'), getOpencodeNativeToolInstruction({})]) {
                expect(prompt).not.toContain('display_image')
                expect(prompt).not.toContain('display_video')
                expect(prompt).not.toContain('display_media')
                expect(prompt).toContain('gotchagent_change_title')
                expect(prompt).toContain('skill_lookup')
            }
        } finally {
            await rm(dir, { recursive: true, force: true })
        }
    })
})
