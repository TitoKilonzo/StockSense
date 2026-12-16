import { fieldErrorsFromBody, messageFromBody } from "./errors";

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, data: unknown, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }

  get fields(): Record<string, string> {
    return fieldErrorsFromBody(this.data);
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * Call the StockSense API through the Next.js proxy. Sign-in cookies are httpOnly and attached by the
 * proxy, so no token ever touches this code. Paths have no leading or trailing slash: "products/12".
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return request<T>(`/api/v1/${path.replace(/^\/+/, "")}`, options);
}

/** Same as `api`, for the few routes the proxy handles itself (sign in, sign out, register). */
export async function authApi<T>(action: "login" | "logout" | "register" | "google" | "phone/request" | "phone/verify", body?: unknown): Promise<T> {
  return request<T>(`/api/auth/${action}`, { method: "POST", body });
}

async function request<T>(url: string, { method = "GET", body, signal }: RequestOptions): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      signal,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, null, "You appear to be offline, or the server can't be reached. Check your connection and try again.");
  }

  if (response.status === 204) return undefined as T;

  let data: unknown = null;
  if ((response.headers.get("content-type") ?? "").includes("json")) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    throw new ApiError(response.status, data, messageFromBody(data, `Something went wrong (error ${response.status}).`));
  }
  return data as T;
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

/** Build "path?a=1&b=2", skipping empty values, so SWR keys stay stable and tidy. */
export function withQuery(path: string, params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}
