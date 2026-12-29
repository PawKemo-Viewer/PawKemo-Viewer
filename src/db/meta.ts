import { tx } from "./core"

export async function setMeta(key: string, value: unknown): Promise<void> {
  await tx("meta", "readwrite", (store) => store.put({ key, value }))
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await tx<{ key: string; value: T } | undefined>("meta", "readonly", (store) => store.get(key))
  return row?.value
}
