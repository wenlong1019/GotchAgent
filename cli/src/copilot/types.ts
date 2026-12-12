import type { PermissionModeOf, Flavors } from '@gotchagent/protocol/types';
import type { CopilotAgentMode } from '@gotchagent/protocol';

export type PermissionMode = PermissionModeOf<typeof Flavors.copilot>;

export interface CopilotMode {
    permissionMode: PermissionMode;
    model?: string;
    effort?: string | null;
    agentMode?: CopilotAgentMode;
}
