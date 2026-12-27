import { getAccountSeenAction, setAccountSeenAction } from "./account-seen-actions";

// localStorage vira só cache; a fonte é a conta (vale em qualquer aparelho).
const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem storage */ } };

/** Valor salvo na conta (ou, se offline/sem login, o deste aparelho). */
export async function readAccountSeen<T>(key: string): Promise<T | null> {
  const remote = await getAccountSeenAction(key).catch(() => undefined);
  if (remote != null) { writeLocal(key, remote); return remote as T; }
  const raw = readLocal(key);
  if (raw == null) return null;
  try { return JSON.parse(raw) as T; } catch { return raw as T; }
}

export async function hasAccountSeen(key: string): Promise<boolean> {
  if (readLocal(key)) return true;
  return (await readAccountSeen(key)) != null;
}

export function markAccountSeen(key: string, value: unknown = 1) {
  writeLocal(key, value);
  setAccountSeenAction(key, value).catch(() => { /* fica só no aparelho */ });
}
