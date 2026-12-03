import type { Dirent } from 'node:fs'
import * as DirentType from '../DirentType/DirentType.ts'

type DirentKind = Pick<
  Dirent,
  'isBlockDevice' | 'isCharacterDevice' | 'isDirectory' | 'isFIFO' | 'isFile' | 'isSocket' | 'isSymbolicLink'
>

export const getDirentType = (dirent: DirentKind): number => {
  if (dirent.isFile()) {
    return DirentType.File
  }
  if (dirent.isDirectory()) {
    return DirentType.Directory
  }
  if (dirent.isSymbolicLink()) {
    return DirentType.Symlink
  }
  if (dirent.isSocket()) {
    return DirentType.Socket
  }
  if (dirent.isBlockDevice()) {
    return DirentType.BlockDevice
  }
  if (dirent.isCharacterDevice()) {
    return DirentType.CharacterDevice
  }
  if (dirent.isFIFO()) {
    return DirentType.Fifo
  }
  return DirentType.Unknown
}
