declare module 'bun:bundle' {
    interface Registry {
        features:
            | 'GOTCHAGENT_TARGET_DARWIN_ARM64'
            | 'GOTCHAGENT_TARGET_DARWIN_X64'
            | 'GOTCHAGENT_TARGET_LINUX_ARM64'
            | 'GOTCHAGENT_TARGET_LINUX_X64'
            | 'GOTCHAGENT'
            | 'GOTCHAGENT_WITHOUT_TUNNEL'
            | 'GOTCHAGENT_TARGET_WIN32_X64';
    }

    export function feature(name: Registry['features']): boolean;
}
