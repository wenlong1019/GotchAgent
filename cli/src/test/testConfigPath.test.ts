import { describe, expect, it } from 'vitest'
import { GOTCHAGENT_TEST_CONFIG_PROVIDE_KEY, requireInjectedTestConfigFile } from './testConfigPath'

describe('requireInjectedTestConfigFile', () => {
    it('returns a non-empty string path', () => {
        expect(requireInjectedTestConfigFile('/tmp/gotchagent-test-config-abc123.json')).toBe(
            '/tmp/gotchagent-test-config-abc123.json'
        )
    })

    it('throws on undefined so we never fall back to a shared global path', () => {
        expect(() => requireInjectedTestConfigFile(undefined)).toThrow(
            /returned no path[\s\S]*do not fall back/
        )
        expect(() => requireInjectedTestConfigFile(undefined)).toThrow(
            GOTCHAGENT_TEST_CONFIG_PROVIDE_KEY
        )
    })

    it('throws on empty string', () => {
        expect(() => requireInjectedTestConfigFile('')).toThrow(/returned no path/)
    })
})
