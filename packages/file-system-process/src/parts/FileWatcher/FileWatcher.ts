import { VError } from '@lvce-editor/verror'
import * as fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { assertUri } from '../AssertUri/AssertUri.ts'

const setupWatcher = async (watcherId: number, uri: string, onChange: () => void): Promise<void> => {
  try {
    const path = fileURLToPath(uri)
    // TODO
    const watcher = fs.watch(path, {})
    for await (const _event of watcher) {
      onChange()
    }
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return
    }
    console.error(new VError(error, `Failed to setup watcher for ${uri}`))
  }
}

// TODO when socket closes, dispose file watcher for this socket
interface WatchSocket {
  readonly send: (message: Readonly<{ jsonrpc: '2.0'; method: string; params: readonly number[] }>) => void
}

export const watchFile = async (socket: WatchSocket, watcherId: number, uri: string): Promise<void> => {
  assertUri(uri)
  // TODO await promise?
  const onChange = (): void => {
    // TODO handle error
    // The watcher receives the socket that owns this notification.
    // eslint-disable-next-line rpc/no-manual-json-rpc-messages
    socket.send({
      jsonrpc: '2.0',
      method: 'FileSystem.executeWatchCallback',
      params: [watcherId],
    })
  }

  // eslint-disable-next-line @typescript-eslint/no-floating-promises
  setupWatcher(watcherId, uri, onChange)
}

export const unwatchFile = (uri: string): void => {
  // TODO
}
