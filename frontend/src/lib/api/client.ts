const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");
function cookie(name: string) {
  const value = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : "";
}
export async function csrf() {
  const response = await fetch(`${base}/sanctum/csrf-cookie`, { credentials: "include" });
  if (!response.ok) throw new Error("CSRF initialization failed");
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method?.toUpperCase() ?? "GET";
  const response = await fetch(`${base}/api/v1${path}`, {
    ...init, credentials: "include",
    headers: { Accept: "application/json", ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(!["GET", "HEAD"].includes(method) ? { "X-XSRF-TOKEN": cookie("XSRF-TOKEN") } : {}), ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw Object.assign(new Error(`API ${response.status}`), { details: body?.error?.details as Record<string, string[]> | undefined });
  }
  return response.json() as Promise<T>;
}
export async function apiBlob(path: string): Promise<Blob> {
  const response = await fetch(`${base}/api/v1${path}`, { credentials: "include", headers: { Accept: "application/octet-stream" } });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.blob();
}
