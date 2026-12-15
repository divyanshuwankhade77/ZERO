// Network replies are read with a size limit, so a huge or endless reply can't fill memory.

/** Read a reply as text, keeping at most maxBytes (the rest is not downloaded). */
export async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  // Content-Length is not checked: it gives the compressed size, and the text can be far larger.
  if (!res.body) return ''
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const room = maxBytes - size
    if (value.byteLength >= room) {
      chunks.push(value.subarray(0, room))
      await reader.cancel()
      break
    }
    chunks.push(value)
    size += value.byteLength
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

/** Read a JSON reply of at most maxBytes. */
export async function readJsonCapped(res: Response, maxBytes: number): Promise<unknown> {
  const text = await readTextCapped(res, maxBytes)
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('The server sent a reply that was too large or not valid.')
  }
}
