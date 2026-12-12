import { trimIdent } from '@/utils/trimIdent';
import { buildAgentTitleSteer, isNameOnceAgentTitlePolicy } from '@/modules/common/agentTitlePolicy';
import { buildTitleInstruction } from './titleInstruction';

/** Shell fallback for `gotchagent doctor inline-media` only — not injected into agent prompts. */
export const INLINE_MEDIA_SHELL_FALLBACK = trimIdent(`
    If display_image / display_video / display_media tools are not in your tool list, inline media via shell from the GotchAgent repo (needs bun + @modelcontextprotocol/sdk):
    cd <gotchagent-repo-root> && bun scripts/tooling/gotchagent-display-image.mjs <GOTCHAGENT-session-id-prefix> <absolute-file-path> "title"
    Use the GotchAgent session uuid prefix from the web URL /sessions/<uuid> (first 8 chars), not cursorSessionId or other agent-native ids.
    Run gotchagent doctor inline-media to list active bridges and copy the exact command.
`);

/**
 * Default (allow_rename) title instructions for OpenCode first-prompt /
 * gotchagent-instructions.md. Cursor uses native MCP overlay + tool descriptions instead
 * (no user-turn prepend — that path was prompt-taint).
 */
export const GOTCHAGENT_MCP_BRIDGE_PROMPT = buildTitleInstruction('gotchagent_change_title');

/** Resolve title steer for the active hub/env agentTitlePolicy (tiann/hapi#271). */
export function getGotchAgentMcpBridgePrompt(env: NodeJS.ProcessEnv = process.env): string {
    if (!isNameOnceAgentTitlePolicy(env)) return GOTCHAGENT_MCP_BRIDGE_PROMPT
    return trimIdent(buildAgentTitleSteer('gotchagent_change_title', env))
}
