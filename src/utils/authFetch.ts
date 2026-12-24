import { auth } from '../lib/firebase';

export async function getAuthHeaders(
  baseHeaders: Record<string, string> = {},
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...baseHeaders };
  try {
    const user = auth?.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Return base headers when token cannot be retrieved
  }
  return headers;
}

export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const rawHeaders = init.headers;
  const merged: Record<string, string> = {};
  if (rawHeaders instanceof Headers) {
    rawHeaders.forEach((v, k) => {
      merged[k] = v;
    });
  } else if (Array.isArray(rawHeaders)) {
    for (const [k, v] of rawHeaders) {
      merged[k] = v;
    }
  } else if (rawHeaders) {
    Object.assign(merged, rawHeaders);
  }
  const authHeaders = await getAuthHeaders(merged);
  return fetch(input, { ...init, headers: authHeaders });
}
