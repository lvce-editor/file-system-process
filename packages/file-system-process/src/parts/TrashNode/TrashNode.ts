import _trash from 'trash'

export const trash = async (path: string): Promise<void> => {
  await _trash(path)
}
