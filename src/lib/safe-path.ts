/**
 * Aceita só caminhos internos do site. Resolver com URL (em vez de checar "//") cobre
 * os desvios que o navegador normaliza: "/\evil.com", "/<tab>/evil.com" etc.
 */
export function safeInternalPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value?.startsWith("/")) return fallback;
  try {
    return new URL(value, "https://internal.invalid").origin === "https://internal.invalid" ? value : fallback;
  } catch {
    return fallback;
  }
}
