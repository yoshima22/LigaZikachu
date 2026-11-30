// Converte os templates da retrospectiva para WebP e envia para assets/retrospectiva/ (upsert).
// Uso: npx tsx scripts/retrospectiva-upload-assets.ts <pasta com N.webp> [N,N,…]
import "dotenv/config";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { join } from "node:path";

config({ path: ".env.local" });
const DIR = process.argv[2];
if (!DIR) { console.error("Informe a pasta das imagens."); process.exit(1); }
const ONLY = process.argv[3]?.split(",").map(Number); // opcional: reenviar só alguns (ex.: 7,8,10)
const TEMPLATES = ONLY ?? [1, 2, 3, 4, 5, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 27, 28, 29, 30, 31]; // 6 = setas; 11–18 sem as setas desenhadas na arte (apagadas antes do envio)

(async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Variáveis do Supabase ausentes.");
  const supabase = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const sharp = (await import("sharp")).default;
  const put = async (name: string, buf: Buffer) => {
    const dest = `retrospectiva/${name}.webp`;
    const { error } = await supabase.storage.from("assets").upload(dest, buf, { contentType: "image/webp", upsert: true, cacheControl: "31536000" });
    if (error) throw new Error(`${name}: ${error.message}`);
    const pub = supabase.storage.from("assets").getPublicUrl(dest).data.publicUrl;
    const head = await fetch(pub, { method: "HEAD" });
    console.log(`${head.ok ? "OK  " : "ERRO"} ${name} ${(buf.length / 1024).toFixed(0)} KB`);
  };
  for (const n of TEMPLATES) {
    const buf = await sharp(join(DIR, `${n}.webp`)).webp({ quality: 88 }).toBuffer();
    await put(`tpl-${String(n).padStart(2, "0")}`, buf);
  }
  if (ONLY) return;
  // Setas: a imagem 6 traz as duas lado a lado; recorta cada uma.
  const arrows = join(DIR, "6.webp");
  const { width = 2000, height = 667 } = await sharp(arrows).metadata();
  for (const [name, left] of [["arrow-left", 0], ["arrow-right", Math.floor(width / 2)]] as const) {
    const half = await sharp(arrows).extract({ left, top: 0, width: Math.floor(width / 2), height }).png().toBuffer(); // trim em passo separado (sharp não combina extract+trim)
    const buf = await sharp(half).trim().resize({ height: 256 }).webp({ lossless: true }).toBuffer();
    await put(name, buf);
  }
})().catch((e) => { console.error("FALHOU:", e.message); process.exit(1); });
