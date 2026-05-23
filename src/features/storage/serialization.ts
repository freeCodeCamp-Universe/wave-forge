const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)

export const sortObjectKeysDeep = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysDeep(item)) as T
  }

  if (!isPlainObject(value)) {
    return value
  }

  return Object.keys(value)
    .sort()
    .reduce<Record<string, unknown>>((sorted, key) => {
      const nextValue = value[key]
      if (nextValue !== undefined) {
        sorted[key] = sortObjectKeysDeep(nextValue)
      }
      return sorted
    }, {}) as T
}

export const serializeDeterministicJson = (value: unknown): string =>
  JSON.stringify(sortObjectKeysDeep(value), null, 2)
