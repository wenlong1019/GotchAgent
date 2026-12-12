import { trimIdent } from "@/utils/trimIdent";
import { buildSessionCitationSteerInstruction, SESSION_CITATION_DISABLED_STEER } from "@gotchagent/protocol/sessionCitation";
import { isPeerToolsDisabled } from "@/modules/common/peerTools";
import { buildAgentTitleSteer, isNameOnceAgentTitlePolicy } from "@/modules/common/agentTitlePolicy";
import { shouldIncludeCoAuthoredBy } from "./claudeSettings";
import { withSessionJobInstruction } from "@/modules/common/sessionJobInstruction";
import { withSessionSummaryInstruction } from "@/modules/common/sessionSummaryInstruction";
import { buildTitleInstruction } from "@/modules/common/titleInstruction";

const PEER_STEER = isPeerToolsDisabled() ? SESSION_CITATION_DISABLED_STEER : buildSessionCitationSteerInstruction({
    inspectTool: 'mcp__gotchagent__inspect_peer',
});

/** Default allow_rename title + peer block (byte-stable when name_once is off). */
const BASE_SYSTEM_PROMPT = (() => trimIdent(`
    ${buildTitleInstruction('mcp__gotchagent__change_title')}
    ${PEER_STEER}
`))();

function buildBaseSystemPrompt(env: NodeJS.ProcessEnv = process.env): string {
    if (!isNameOnceAgentTitlePolicy(env)) return BASE_SYSTEM_PROMPT;
    return trimIdent(`
        ${buildAgentTitleSteer('mcp__gotchagent__change_title', env)}
        ${PEER_STEER}
    `);
}

/**
 * Co-authored-by credits to append when enabled
 */
const CO_AUTHORED_CREDITS = (() => trimIdent(`
    When making commit messages, you SHOULD also give credit to GotchAgent like so:

    <main commit message>

    via [GotchAgent](https://github.com/wenlong1019/GotchAgent)

    Co-Authored-By: GotchAgent <gotchagent@users.noreply.github.com>
`))();

/**
 * Resolve the Claude append-system-prompt text.
 * Co-Authored-By is read once from Claude settings; session-summary contract
 * and agent title policy are resolved at call time so hub toggle / env apply
 * after session bootstrap.
 */
export function getSystemPrompt(env: NodeJS.ProcessEnv = process.env): string {
    const includeCoAuthored = shouldIncludeCoAuthoredBy();
    const basePrompt = buildBaseSystemPrompt(env);
    const base = includeCoAuthored
        ? basePrompt + '\n\n' + CO_AUTHORED_CREDITS
        : basePrompt;
    return withSessionSummaryInstruction(withSessionJobInstruction(base), env);
}
