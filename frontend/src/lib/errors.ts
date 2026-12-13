/** Turn Django REST Framework error bodies into text people can read. */

function collect(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    value.forEach((v) => collect(v, out));
  } else if (value && typeof value === "object") {
    Object.values(value as Record<string, unknown>).forEach((v) => collect(v, out));
  }
}

/** One sentence-ish message for any error body: `{detail}`, `{field: [..]}`, nested lists, or plain text. */
export function messageFromBody(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
  }
  const parts: string[] = [];
  collect(data, parts);
  return parts.length ? parts.join(" ") : fallback;
}

/** Messages keyed by top-level field, for showing next to inputs. Nested errors are joined. */
export function fieldErrorsFromBody(data: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return result;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (key === "detail") continue;
    const parts: string[] = [];
    collect(value, parts);
    if (parts.length) result[key] = parts.join(" ");
  }
  return result;
}
