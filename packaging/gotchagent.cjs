#!/usr/bin/env node
const { homedir } = require('node:os')
const { join, isAbsolute } = require('node:path')
const { readFileSync } = require('node:fs')
const base = require('./package.json').version
const home = process.env.GOTCHAGENT_HOME || join(homedir(), '.gotchagent')
if (!isAbsolute(home)) throw new Error('GOTCHAGENT_HOME must be an absolute path')
if (!process.execve) throw new Error('GotchAgent needs Node.js 22.16+ with process.execve')
let root = __dirname
try {
    const selection = JSON.parse(readFileSync(join(home, 'releases/selection.json'), 'utf8'))
    if (selection.base === base && selection.current !== base) {
        if (!/^\d+\.\d+\.\d+$/.test(selection.current)) throw new Error('Invalid GotchAgent version')
        root = join(home, 'releases', selection.current, 'node_modules/gotchagent')
    }
} catch (error) {
    if (error.code !== 'ENOENT') throw error
}
const bin = join(root, 'bin', 'gotchagent-' + process.arch)
const args = process.argv.slice(2)
const env = {
    ...process.env, GOTCHAGENT_HOME: home,
    GOTCHAGENT_API_URL: process.env.GOTCHAGENT_API_URL || 'http://127.0.0.1:' + (process.env.GOTCHAGENT_LISTEN_PORT || '3006'),
    GOTCHAGENT_LAUNCHER: __filename, GOTCHAGENT_BASE_VERSION: base, GOTCHAGENT_CLI_EXECUTABLE: bin
}
// The native executable uses its real cwd. An inherited override would pin Runner children to the launch directory.
delete env.GOTCHAGENT_INVOKED_CWD
if (args[0] === 'tmux') process.execve('/usr/bin/env', ['env', ...args], env)
process.execve(bin, [bin, ...args], env)
