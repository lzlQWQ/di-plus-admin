// 只合并同一授权上下文中仍在进行的选项与扩展定义读取。请求结束后不保留结果。
export function pendingReads<T>() {
  const entries = new Map<string, { current: () => boolean; response: Promise<T>; joined: boolean }>();
  function read(key: string, current: () => boolean, load: () => Promise<T>) {
    const existing = entries.get(key);
    if (existing?.current()) {
      existing.joined = true;
      return existing.response.then((value) => structuredClone(value));
    }
    const response = load().finally(() => {
      if (entries.get(key)?.response === response) entries.delete(key);
    });
    const entry = { current, response, joined: false };
    entries.set(key, entry);
    return response.then((value) => entry.joined ? structuredClone(value) : value);
  }
  return { read, clear: () => entries.clear() };
}
