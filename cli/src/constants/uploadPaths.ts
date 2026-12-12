import { join } from 'path'
import { tmpdir } from 'os'

export const GOTCHAGENT_BLOBS_DIR_NAME = 'gotchagent-blobs'

export function getGotchAgentBlobsDir(): string {
    return join(tmpdir(), GOTCHAGENT_BLOBS_DIR_NAME)
}
