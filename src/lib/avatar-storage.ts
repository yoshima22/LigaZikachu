// Server-only — upload de avatares para o Supabase Storage.
// Avatares eram salvos como data-URL base64 (até 1,2MB) na coluna players.avatarUrl,
// o que multiplicava o egress do banco em todo select do campo. Agora o arquivo vai
// para o bucket "assets" e o banco guarda só a URL pública (~100 bytes).
import { createClient } from "@supabase/supabase-js";

const BUCKET = "assets";

function base64ToBuffer(dataUrl: string): Buffer {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) throw new Error("Formato de imagem inválido.");
  return Buffer.from(match[2], "base64");
}

function getStorageClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  return createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const AVATAR_SIZE = 256;
const AVATAR_TARGET_BYTES = 800_000;
const AVATAR_MAX_BYTES = 2_500_000;
export const AVATAR_SOURCE_MAX_BYTES = 15 * 1024 * 1024;

/** Deixa qualquer imagem no formato do avatar: quadrado de 256px (corte central) em WebP, mantendo a animação. */
export async function adaptAvatar(input: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const meta = await sharp(input, { animated: true }).metadata();
  const ready = meta.format === "webp" && meta.width === AVATAR_SIZE && (meta.pageHeight ?? meta.height) === AVATAR_SIZE;
  if (ready && input.length <= AVATAR_MAX_BYTES) return input; // já adaptado na prévia: não recomprime
  let out = input;
  for (const quality of [82, 60, 40, 20]) {
    out = await sharp(input, { animated: true }).rotate().resize(AVATAR_SIZE, AVATAR_SIZE, { fit: "cover" }).webp({ quality, effort: 2 }).toBuffer();
    if (out.length <= AVATAR_TARGET_BYTES) break;
  }
  if (out.length > AVATAR_MAX_BYTES) throw new Error("Animação longa demais para um avatar.");
  return out;
}

const tempAvatarPath = (playerId: string) => `avatars/tmp-${playerId}`;

/** URL assinada para o navegador enviar um GIF grande direto ao Storage (a Vercel limita o corpo da requisição a 4,5 MB). */
export async function createAvatarUploadUrl(playerId: string): Promise<string> {
  const supabase = getStorageClient();
  if (!supabase) throw new Error("Storage não configurado (SUPABASE_SERVICE_ROLE_KEY ausente).");
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(tempAvatarPath(playerId), { upsert: true });
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

/** Lê o GIF temporário do jogador, adapta e devolve pronto para a prévia. O temporário é sempre apagado. */
export async function adaptUploadedAvatar(playerId: string): Promise<string> {
  const supabase = getStorageClient();
  if (!supabase) throw new Error("Storage não configurado (SUPABASE_SERVICE_ROLE_KEY ausente).");
  const path = tempAvatarPath(playerId);
  try {
    const { data, error } = await supabase.storage.from(BUCKET).download(path);
    if (error) throw new Error(error.message);
    if (data.size > AVATAR_SOURCE_MAX_BYTES) throw new Error("Arquivo grande demais.");
    const out = await adaptAvatar(Buffer.from(await data.arrayBuffer()));
    return `data:image/webp;base64,${out.toString("base64")}`;
  } finally {
    await supabase.storage.from(BUCKET).remove([path]).catch(() => undefined);
  }
}

/**
 * Sobe um avatar base64 para o Storage e retorna a URL pública.
 * Caminho com timestamp para evitar CDN servindo versão antiga; remove
 * versões anteriores do mesmo jogador (best effort).
 */
export async function uploadAvatarToStorage(playerId: string, dataUrl: string): Promise<string> {
  const supabase = getStorageClient();
  if (!supabase) throw new Error("Storage não configurado (SUPABASE_SERVICE_ROLE_KEY ausente).");

  const buffer = await adaptAvatar(base64ToBuffer(dataUrl));
  const storagePath = `avatars/${playerId}-${Date.now()}.webp`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, buffer, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
  if (uploadError) throw new Error(uploadError.message);

  // Limpa versões anteriores do avatar deste jogador (não bloqueia em caso de falha)
  try {
    const { data: existing } = await supabase.storage.from(BUCKET).list("avatars", { search: `${playerId}-` });
    const stale = (existing ?? [])
      .filter((f) => f.name.startsWith(`${playerId}-`) && `avatars/${f.name}` !== storagePath)
      .map((f) => `avatars/${f.name}`);
    if (stale.length > 0) await supabase.storage.from(BUCKET).remove(stale);
  } catch { /* best effort */ }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
}
