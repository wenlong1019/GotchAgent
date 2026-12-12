import { describe, expect, it } from 'vitest'
import { getPathDisplayName } from './path'

describe('getPathDisplayName', () => {
    it('keeps the final two segments for nested POSIX paths', () => {
        expect(getPathDisplayName('/home/user/coding/gotchagent')).toBe('coding/gotchagent')
    })

    it('supports Windows path separators', () => {
        expect(getPathDisplayName('C:\\Users\\Ananovo\\Downloads\\Agent\\GotchAgent')).toBe('Agent/GotchAgent')
    })

    it('keeps short paths and the fallback group unchanged', () => {
        expect(getPathDisplayName('gotchagent')).toBe('gotchagent')
        expect(getPathDisplayName('Other')).toBe('Other')
        expect(getPathDisplayName('')).toBe('')
    })
})
