export function notificationStorageKey(userId: string) {
  return `cots:notification-read:${userId}`;
}

export function parseReadNotifications(snapshot: string): string[] {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
  } catch { return []; }
}

export function storeReadNotifications(storage: Pick<Storage, "getItem" | "setItem">, userId: string, ids: readonly string[]) {
  const key = notificationStorageKey(userId);
  const previous = parseReadNotifications(storage.getItem(key) ?? "[]");
  storage.setItem(key, JSON.stringify([...new Set([...previous, ...ids])]));
}
