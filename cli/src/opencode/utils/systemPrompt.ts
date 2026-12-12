/**
 * OpenCode-specific system prompt for GotchAgent title, peer, and skill tools.
 *
 * OpenCode exposes MCP tools with the naming pattern: <server-name>_<tool-name>
 * The gotchagent MCP server exposes `change_title`, `display_image`, `display_video`, and `display_media`.
 */

import { trimIdent } from '@/utils/trimIdent';
import { buildSessionCitationSteerInstruction, SESSION_CITATION_DISABLED_STEER } from '@gotchagent/protocol/sessionCitation';
import { isPeerToolsDisabled } from '@/modules/common/peerTools';
import { getGotchAgentMcpBridgePrompt, GOTCHAGENT_MCP_BRIDGE_PROMPT } from '@/modules/common/gotchagentMcpBridgePrompt';
import { SKILL_LOOKUP_INSTRUCTION } from '@/modules/common/skillLookupInstruction';
import { withSessionJobInstruction } from '@/modules/common/sessionJobInstruction';
import { withSessionSummaryInstruction } from '@/modules/common/sessionSummaryInstruction';

const PEER_STEER = isPeerToolsDisabled() ? SESSION_CITATION_DISABLED_STEER : buildSessionCitationSteerInstruction({
    inspectTool: 'gotchagent_inspect_peer',
});

/**
 * Title, peer, and skill instructions for OpenCode to call the GotchAgent MCP tools.
 * Default allow_rename text stays byte-stable; getTitleInstruction swaps under name_once.
 */
export const TITLE_INSTRUCTION = trimIdent(`
    ${GOTCHAGENT_MCP_BRIDGE_PROMPT}
    ${PEER_STEER}
    ${SKILL_LOOKUP_INSTRUCTION}
`);

export function getTitleInstruction(env: NodeJS.ProcessEnv = process.env): string {
    const body = trimIdent(`
        ${getGotchAgentMcpBridgePrompt(env)}
        ${PEER_STEER}
        ${SKILL_LOOKUP_INSTRUCTION}
    `)
    return withSessionSummaryInstruction(withSessionJobInstruction(body), env)
}

/**
 * Instruction prepended to native ACP session prompts. change_title rides the
 * same MCP bridge; manual titles take precedence over native ACP title sync.
 */
export const OPENCODE_NATIVE_TOOL_INSTRUCTION = trimIdent(`
    ${GOTCHAGENT_MCP_BRIDGE_PROMPT}
    ${PEER_STEER}
    ${SKILL_LOOKUP_INSTRUCTION}
`);

export function getOpencodeNativeToolInstruction(env: NodeJS.ProcessEnv = process.env): string {
    const body = trimIdent(`
        ${getGotchAgentMcpBridgePrompt(env)}
        ${PEER_STEER}
        ${SKILL_LOOKUP_INSTRUCTION}
    `)
    return withSessionSummaryInstruction(withSessionJobInstruction(body), env)
}

/**
 * The system prompt to inject for OpenCode sessions.
 */
export const opencodeSystemPrompt = TITLE_INSTRUCTION;

/**
 * Instruction prepended to OpenCode prompts while GotchAgent plan mode is active.
 */
export const PLAN_MODE_INSTRUCTION = trimIdent(`
    You are in plan mode. Do not execute tools or make changes. Analyze the request, ask clarifying questions if needed, and respond with a concise implementation plan only.
`);
