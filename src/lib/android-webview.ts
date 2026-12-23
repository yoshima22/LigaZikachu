/** App Android (WebView): o sistema pode limpar os cookies, por isso ele guarda um backup da sessão. */
export function isAndroidWebView(userAgent: string | null | undefined): boolean {
  return /Android.*; wv\)/.test(userAgent ?? "");
}
