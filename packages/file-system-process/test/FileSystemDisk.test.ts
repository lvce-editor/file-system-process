import type * as Fs from 'node:fs/promises'
import { test, expect, jest } from '@jest/globals'
import { constants, type BigIntStats, type Dirent, type Stats } from 'node:fs'
import { join } from 'node:path'

// Mock functions
const mockCp = jest.fn<typeof Fs.cp>()
const mockAccess = jest.fn<(path: string, mode: number) => Promise<void>>()
const mockReadFile = jest.fn<(path: string, encoding?: BufferEncoding) => Promise<string | Buffer>>()
const mockWriteFile = jest.fn<(path: string, content: string, encoding?: BufferEncoding) => Promise<void>>()
const mockReaddir =
  jest.fn<(path: string, options: Readonly<{ withFileTypes: true }>) => Promise<readonly Omit<Dirent, 'parentPath'>[]>>()
const mockMkdir = jest.fn<(path: string, options: Readonly<{ recursive: true }>) => Promise<void>>()
const mockLstat = jest.fn<(path: string) => Promise<Pick<Stats, 'isDirectory' | 'isSymbolicLink'>>>()
const mockRename = jest.fn<typeof Fs.rename>()
const mockStat = jest.fn<(path: string) => Promise<Partial<Stats> | Partial<BigIntStats> | undefined>>()
const mockChmod = jest.fn<typeof Fs.chmod>()
const mockRm = jest.fn<typeof Fs.rm>()
const mockFileURLToPath = jest.fn<(url: string) => string>()
const mockHomedir = jest.fn()
const mockTrash = jest.fn<(path: string) => Promise<void>>()
const mockIsEnoentError = jest.fn()
const mockGetDirentType = jest.fn()
const mockGetFolderSizeInternal = jest.fn<(path: string) => Promise<number>>()

// Setup all mocks at the top
jest.unstable_mockModule('node:fs/promises', () => ({
  access: mockAccess,
  chmod: mockChmod,
  cp: mockCp,
  lstat: mockLstat,
  mkdir: mockMkdir,
  readdir: mockReaddir,
  readFile: mockReadFile,
  rename: mockRename,
  rm: mockRm,
  stat: mockStat,
  writeFile: mockWriteFile,
}))

jest.unstable_mockModule('node:url', () => ({
  fileURLToPath: mockFileURLToPath,
}))

jest.unstable_mockModule('node:os', () => ({
  homedir: mockHomedir,
}))

jest.unstable_mockModule('../src/parts/Trash/Trash.js', () => ({
  trash: mockTrash,
}))

jest.unstable_mockModule('../src/parts/IsEnoentError/IsEnoentError.js', () => ({
  isEnoentError: mockIsEnoentError,
}))

jest.unstable_mockModule('../src/parts/GetDirentType/GetDirentType.js', () => ({
  getDirentType: mockGetDirentType,
}))

jest.unstable_mockModule('../src/parts/GetFolderSizeInternal/GetFolderSizeInternal.js', () => ({
  getFolderSizeInternal: mockGetFolderSizeInternal,
}))

test('getFileSize returns the file size without reading its contents', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/test.txt')
  mockStat.mockResolvedValue({ size: 1024 })
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await expect(FileSystemDisk.getFileSize('file:///test.txt')).resolves.toBe(1024)
  expect(mockStat).toHaveBeenCalledWith('/test.txt')
  expect(mockReadFile).not.toHaveBeenCalled()
})

test('isReadonly should return false when directory is writable', async (): Promise<void> => {
  mockAccess.mockResolvedValue(undefined)
  mockFileURLToPath.mockReturnValue('/test')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  expect(await FileSystemDisk.isReadonly('file:///test')).toBe(false)
  expect(mockAccess).toHaveBeenCalledWith('/test', constants.W_OK)
})

test.each(['EACCES', 'EROFS'])('isReadonly should return true for %s', async (code): Promise<void> => {
  mockAccess.mockRejectedValue(Object.assign(new Error('readonly'), { code }))
  mockFileURLToPath.mockReturnValue('/test')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  expect(await FileSystemDisk.isReadonly('file:///test')).toBe(true)
})

test('isReadonly should preserve unexpected errors', async (): Promise<void> => {
  mockAccess.mockRejectedValue(Object.assign(new Error('missing'), { code: 'ENOENT' }))
  mockFileURLToPath.mockReturnValue('/test')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await expect(FileSystemDisk.isReadonly('file:///test')).rejects.toThrow('Failed to check whether "file:///test" is readonly')
})

test('copy should copy files successfully', async (): Promise<void> => {
  mockCp.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await FileSystemDisk.copy('file:///source', 'file:///target')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///source')
  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///target')
  expect(mockCp).toHaveBeenCalledWith('/source', '/target', { recursive: true })
})

test('copy should throw error for invalid source URI', async (): Promise<void> => {
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.copy('invalid://source', 'file:///target')).rejects.toThrow('path must be a valid file uri')
})

test('copy should throw error for invalid target URI', async (): Promise<void> => {
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.copy('file:///source', 'invalid://target')).rejects.toThrow('path must be a valid file uri')
})

test('copy should handle same source and dest error', async (): Promise<void> => {
  const error = new Error('Invalid src or dest: cp returned EINVAL (src and dest cannot be the same)')
  mockCp.mockRejectedValue(error)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.copy('file:///same', 'file:///same')).rejects.toThrow(
    'Failed to copy "file:///same" to "file:///same": src and dest cannot be the same',
  )
})

test('readFile should read file successfully', async (): Promise<void> => {
  const content = 'file content'
  mockReadFile.mockResolvedValue(content)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.readFile('file:///test.txt')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockReadFile).toHaveBeenCalledWith('/test.txt', 'utf8')
  expect(result).toBe(content)
})

test('readFile should read file with custom encoding', async (): Promise<void> => {
  const content = Buffer.from('binary content')
  mockReadFile.mockResolvedValue(content)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.readFile('file:///test.bin', 'binary')

  expect(mockReadFile).toHaveBeenCalledWith('/test.bin', 'binary')
})

test('getFileHash should return the sha256 hash', async (): Promise<void> => {
  mockStat.mockResolvedValue({ ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n })
  mockReadFile.mockResolvedValue(Buffer.from('file content'))
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.getFileHash('file:///test.txt')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockReadFile).toHaveBeenCalledWith('/test.txt')
  expect(result).toBe('e0ac3601005dfa1864f5392aabaf7d898b1b5bab854f1acb4491bcd806b76b0c')
})

test('getFileHash should throw FileNotFoundError for missing file', async (): Promise<void> => {
  const error = new Error('ENOENT')
  mockStat.mockRejectedValue(error)
  mockIsEnoentError.mockReturnValue(true)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await expect(FileSystemDisk.getFileHash('file:///missing.txt')).rejects.toThrow('File not found')
})

test('getFileHashes should return hashes in uri order and null for missing files', async (): Promise<void> => {
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))
  mockReadFile.mockImplementation(async (path: string) => {
    return Buffer.from(path)
  })
  mockStat.mockImplementation(async (path: string) => {
    if (path === '/missing.txt') {
      throw new Error('ENOENT')
    }
    return { ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: BigInt(path.length) }
  })
  mockIsEnoentError.mockImplementation((error: unknown) => error instanceof Error && error.message === 'ENOENT')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  const result = await FileSystemDisk.getFileHashes(['file:///first.txt', 'file:///missing.txt', 'file:///second.txt'])

  expect(result).toEqual([
    '33b90cce76cc7c91dc57b14be407ed22ceb1c0a04911b021997ec9c6d2e81e08',
    null,
    '2f5babddddb5b319348271b962fad17ff9cabc2bb2a297262e02323e06a58ad2',
  ])
})

test('getFileHashes reuses persisted hashes after an in-memory cache reset', async (): Promise<void> => {
  const cacheDirectory = join('cache', 'lvce')
  const cachePath = join(cacheDirectory, 'file-system-process', 'file-hashes-v1.json')
  let manifest = ''
  let sourceReads = 0
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))
  mockReadFile.mockImplementation(async (path: string) => {
    if (path === cachePath) {
      if (!manifest) {
        throw new Error('ENOENT')
      }
      return manifest
    }
    sourceReads++
    return Buffer.from('export const value = 1')
  })
  mockWriteFile.mockImplementation(async (_path: string, content: string) => {
    manifest = content
  })
  mockMkdir.mockResolvedValue(undefined)
  mockRename.mockResolvedValue(undefined)
  mockStat.mockResolvedValue({ ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 22n })
  mockIsEnoentError.mockImplementation((error: unknown) => error instanceof Error && error.message === 'ENOENT')
  mockStat.mockClear()
  const FileHashCache = await import('../src/parts/FileHashCache/FileHashCache.js')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  FileHashCache.configure(cacheDirectory)

  const coldHashes = await FileSystemDisk.getFileHashes(['file:///workspace/file.ts'])
  FileHashCache.configure(cacheDirectory)
  const warmHashes = await FileSystemDisk.getFileHashes(['file:///workspace/file.ts'])
  FileHashCache.configure()

  expect(warmHashes).toEqual(coldHashes)
  expect(sourceReads).toBe(1)
  expect(mockStat).toHaveBeenCalledTimes(3)
})

test('getFileHash reuses a cached hash when file metadata is unchanged', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/cached-hash.txt')
  mockStat.mockResolvedValue({ ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n })
  mockReadFile.mockResolvedValue(Buffer.from('cached content'))
  mockReadFile.mockClear()
  mockStat.mockClear()
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  const first = await FileSystemDisk.getFileHash('file:///cached-hash.txt')
  const second = await FileSystemDisk.getFileHash('file:///cached-hash.txt')

  expect(second).toBe(first)
  expect(mockReadFile).toHaveBeenCalledTimes(1)
  expect(mockStat).toHaveBeenCalledTimes(3)
})

test('getFileHash reads the file again when metadata changes', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/changed-hash.txt')
  const stats = [
    { ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n },
    { ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n },
    { ctimeNs: 6n, dev: 1n, ino: 2n, mtimeNs: 5n, size: 4n },
    { ctimeNs: 6n, dev: 1n, ino: 2n, mtimeNs: 5n, size: 4n },
  ]
  mockStat.mockImplementation(async () => stats.shift())
  mockReadFile.mockResolvedValueOnce(Buffer.from('old')).mockResolvedValueOnce(Buffer.from('new'))
  mockReadFile.mockClear()
  mockStat.mockClear()
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  const first = await FileSystemDisk.getFileHash('file:///changed-hash.txt')
  const second = await FileSystemDisk.getFileHash('file:///changed-hash.txt')

  expect(second).not.toBe(first)
  expect(mockReadFile).toHaveBeenCalledTimes(2)
  expect(mockStat).toHaveBeenCalledTimes(4)
})

test.each(['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs'] as const)(
  'getFileHash invalidates the cache when %s changes',
  async (field): Promise<void> => {
    mockFileURLToPath.mockReturnValue(`/changed-${field}.txt`)
    const initialStats = { ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n }
    const changedStats = { ...initialStats, [field]: initialStats[field] + 1n }
    const stats = [initialStats, initialStats, changedStats, changedStats]
    mockStat.mockImplementation(async () => stats.shift())
    mockReadFile.mockResolvedValueOnce(Buffer.from('old')).mockResolvedValueOnce(Buffer.from('new'))
    mockReadFile.mockClear()
    mockStat.mockClear()
    const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

    const first = await FileSystemDisk.getFileHash(`file:///changed-${field}.txt`)
    const second = await FileSystemDisk.getFileHash(`file:///changed-${field}.txt`)

    expect(second).not.toBe(first)
    expect(mockReadFile).toHaveBeenCalledTimes(2)
  },
)

test('getFileHash does not cache a hash when the file changes during the read', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/changed-during-read.txt')
  const stats = [
    { ctimeNs: 5n, dev: 1n, ino: 2n, mtimeNs: 4n, size: 3n },
    { ctimeNs: 6n, dev: 1n, ino: 2n, mtimeNs: 5n, size: 4n },
    { ctimeNs: 6n, dev: 1n, ino: 2n, mtimeNs: 5n, size: 4n },
    { ctimeNs: 6n, dev: 1n, ino: 2n, mtimeNs: 5n, size: 4n },
  ]
  mockStat.mockImplementation(async () => stats.shift())
  mockReadFile.mockResolvedValueOnce(Buffer.from('old')).mockResolvedValueOnce(Buffer.from('new'))
  mockReadFile.mockClear()
  mockStat.mockClear()
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await FileSystemDisk.getFileHash('file:///changed-during-read.txt')
  await FileSystemDisk.getFileHash('file:///changed-during-read.txt')

  expect(mockReadFile).toHaveBeenCalledTimes(2)
  expect(mockStat).toHaveBeenCalledTimes(4)
})

test('getFileHashes should reject a non-array input', async (): Promise<void> => {
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  // @ts-expect-error Testing runtime input validation
  await expect(FileSystemDisk.getFileHashes('file:///test.txt')).rejects.toThrow('uris must be an array')
})

test('readFile should throw FileNotFoundError for missing file', async (): Promise<void> => {
  const error = new Error('ENOENT')
  mockReadFile.mockRejectedValue(error)
  mockIsEnoentError.mockReturnValue(true)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.readFile('file:///missing.txt')).rejects.toThrow('File not found')
})

test('writeFile should write file successfully', async (): Promise<void> => {
  mockWriteFile.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.writeFile('file:///test.txt', 'content')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockWriteFile).toHaveBeenCalledWith('/test.txt', 'content', 'utf8')
})

test('writeFile should write file with custom encoding', async (): Promise<void> => {
  mockWriteFile.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.writeFile('file:///test.txt', 'content', 'binary')

  expect(mockWriteFile).toHaveBeenCalledWith('/test.txt', 'content', 'binary')
})

test('remove should remove file successfully', async (): Promise<void> => {
  mockTrash.mockResolvedValue(undefined)
  mockHomedir.mockReturnValue('/home/user')
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.remove('file:///test.txt')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockTrash).toHaveBeenCalledWith('/test.txt')
})

test('remove should not remove root directory', async (): Promise<void> => {
  const consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.remove('file:///')

  expect(consoleSpy).toHaveBeenCalledWith('not removing path')
  consoleSpy.mockRestore()
})

test('remove should not remove home directory', async (): Promise<void> => {
  const consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
  mockHomedir.mockReturnValue('/home/user')
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.remove('file:///home/user')

  expect(consoleSpy).toHaveBeenCalledWith('not removing path')
  consoleSpy.mockRestore()
})

test('remove should throw VError when trash fails', async (): Promise<void> => {
  const error = new Error('Trash failed')
  mockTrash.mockRejectedValue(error)
  mockHomedir.mockReturnValue('/home/user')
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.remove('file:///test.txt')).rejects.toThrow('Failed to remove "file:///test.txt"')
})

test('forceRemove permanently removes a directory without following symbolic links', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/test')
  mockLstat.mockResolvedValue({ isDirectory: () => true, isSymbolicLink: () => false })
  mockRm.mockResolvedValue(undefined)
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await FileSystemDisk.forceRemove('file:///test')

  expect(mockRm).toHaveBeenCalledWith('/test', { force: false, recursive: true })
})

test('forceRemove removes a symbolic link without recursively traversing it', async (): Promise<void> => {
  mockFileURLToPath.mockReturnValue('/test-link')
  mockLstat.mockResolvedValue({ isDirectory: () => false, isSymbolicLink: () => true })
  mockRm.mockResolvedValue(undefined)
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await FileSystemDisk.forceRemove('file:///test-link')

  expect(mockRm).toHaveBeenCalledWith('/test-link', { force: false, recursive: false })
})

test.each(['/', '~', '/home/user'])('forceRemove rejects protected path %s', async (path): Promise<void> => {
  mockRm.mockClear()
  mockFileURLToPath.mockReturnValue(path)
  mockHomedir.mockReturnValue('/home/user')
  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')

  await expect(FileSystemDisk.forceRemove(`file://${path}`)).rejects.toThrow('Cannot remove a filesystem root or home directory')
  expect(mockRm).not.toHaveBeenCalled()
})

test('readDirWithFileTypes should read directory successfully', async (): Promise<void> => {
  const mockDirents = [
    {
      isBlockDevice: (): boolean => false,
      isCharacterDevice: (): boolean => false,
      isDirectory: (): boolean => false,
      isFIFO: (): boolean => false,
      isFile: (): boolean => true,
      isSocket: (): boolean => false,
      isSymbolicLink: (): boolean => false,
      name: 'file1.txt',
    },
    {
      isBlockDevice: (): boolean => false,
      isCharacterDevice: (): boolean => false,
      isDirectory: (): boolean => true,
      isFIFO: (): boolean => false,
      isFile: (): boolean => false,
      isSocket: (): boolean => false,
      isSymbolicLink: (): boolean => false,
      name: 'dir1',
    },
  ]
  mockReaddir.mockResolvedValue(mockDirents)
  mockGetDirentType
    .mockReturnValueOnce(1) // File
    .mockReturnValueOnce(2) // Directory
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.readDirWithFileTypes('file:///test')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test')
  expect(mockReaddir).toHaveBeenCalledWith('/test', { withFileTypes: true })
  expect(result).toHaveLength(2)
  expect(result[0]).toEqual({ name: 'file1.txt', type: 1 })
  expect(result[1]).toEqual({ name: 'dir1', type: 2 })
})

test('readDirWithFileTypes should throw VError when directory read fails', async (): Promise<void> => {
  const error = new Error('Permission denied')
  mockReaddir.mockRejectedValue(error)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.readDirWithFileTypes('file:///test')).rejects.toThrow('Failed to read directory "file:///test"')
})

test('mkdir should create directory successfully', async (): Promise<void> => {
  mockMkdir.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.mkdir('file:///newdir')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///newdir')
  expect(mockMkdir).toHaveBeenCalledWith('/newdir', { recursive: true })
})

test('mkdir should throw VError when directory creation fails', async (): Promise<void> => {
  const error = new Error('Permission denied')
  mockMkdir.mockRejectedValue(error)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.mkdir('file:///newdir')).rejects.toThrow('Failed to create directory "file:///newdir"')
})

test('rename should rename file successfully', async (): Promise<void> => {
  mockRename.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.rename('file:///old.txt', 'file:///new.txt')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///old.txt')
  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///new.txt')
  expect(mockRename).toHaveBeenCalledWith('/old.txt', '/new.txt')
})

test('rename should use fallback rename for EXDEV error', async (): Promise<void> => {
  const error = { code: 'EXDEV' }
  mockRename.mockRejectedValue(error)
  mockCp.mockResolvedValue(undefined)
  mockRm.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.rename('file:///old.txt', 'file:///new.txt')

  expect(mockCp).toHaveBeenCalledWith('/old.txt', '/new.txt', { recursive: true })
  expect(mockRm).toHaveBeenCalledWith('/old.txt', { recursive: true })
})

test('rename should throw VError for other rename errors', async (): Promise<void> => {
  const error = new Error('Permission denied')
  mockRename.mockRejectedValue(error)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.rename('file:///old.txt', 'file:///new.txt')).rejects.toThrow(
    'Failed to rename "file:///old.txt" to "file:///new.txt"',
  )
})

test('stat should get file stats successfully', async (): Promise<void> => {
  const mockStats = {
    isBlockDevice: (): boolean => false,
    isCharacterDevice: (): boolean => false,
    isDirectory: (): boolean => false,
    isFIFO: (): boolean => false,
    isFile: (): boolean => true,
    isSocket: (): boolean => false,
    isSymbolicLink: (): boolean => false,
  }
  mockStat.mockResolvedValue(mockStats)
  mockGetDirentType.mockReturnValue(1) // File
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.stat('file:///test.txt')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockStat).toHaveBeenCalledWith('/test.txt')
  expect(result).toBe(1)
})

test('chmod should change file permissions successfully', async (): Promise<void> => {
  mockChmod.mockResolvedValue(undefined)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await FileSystemDisk.chmod('file:///test.txt', 0o644)

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.txt')
  expect(mockChmod).toHaveBeenCalledWith('/test.txt', 0o644)
})

test('readJson should read JSON file successfully', async (): Promise<void> => {
  const jsonContent = '{"key": "value"}'
  mockReadFile.mockResolvedValue(jsonContent)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.readJson('file:///test.json')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///test.json')
  expect(mockReadFile).toHaveBeenCalledWith('/test.json', 'utf8')
  expect(result).toEqual({ key: 'value' })
})

test('readJson should throw FileNotFoundError for missing JSON file', async (): Promise<void> => {
  const error = new Error('ENOENT')
  mockReadFile.mockRejectedValue(error)
  mockIsEnoentError.mockReturnValue(true)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.readJson('file:///missing.json')).rejects.toThrow('File not found')
})

test('readJson should throw VError for invalid JSON', async (): Promise<void> => {
  const invalidJson = 'invalid json'
  mockReadFile.mockResolvedValue(invalidJson)
  mockIsEnoentError.mockReturnValue(false)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  await expect(FileSystemDisk.readJson('file:///invalid.json')).rejects.toThrow('Failed to read file as json')
})

test('getFolderSize should get folder size successfully', async (): Promise<void> => {
  mockGetFolderSizeInternal.mockResolvedValue(1024)
  mockFileURLToPath.mockImplementation((url: string): string => url.replace('file://', ''))

  const FileSystemDisk = await import('../src/parts/FileSystemDisk/FileSystemDisk.js')
  const result = await FileSystemDisk.getFolderSize('file:///testdir')

  expect(mockFileURLToPath).toHaveBeenCalledWith('file:///testdir')
  expect(mockGetFolderSizeInternal).toHaveBeenCalledWith('/testdir')
  expect(result).toBe(1024)
})
