import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

// Fuso horário do Brasil — afeta todas as datas server-side (new Date(), toLocaleString, etc.)
process.env.TZ = "America/Sao_Paulo";

// Versão das imagens do World Mode: muda com o conteúdo, para o navegador nunca misturar imagens antigas e novas.
const worldArt = createHash("sha1");
for (const file of readdirSync("public/mundo", { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/")).sort()) worldArt.update(file).update(readFileSync(file));

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    TZ: "America/Sao_Paulo",
    // Gravada na página e na resposta do servidor: se diferem, a aba está desatualizada.
    NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev",
    NEXT_PUBLIC_WORLD_ART: worldArt.digest("hex").slice(0, 10),
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // ponytail: CSP sem script-src; restringir scripts exige nonce em todas as páginas.
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/:path*\\.(png|jpg|jpeg|gif|webp|svg|ico|avif)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  images: {
    // Desliga o Image Optimizer do Vercel. As imagens já estão em CDNs
    // (Supabase Storage, Limitless e /sprites no CDN estático do Vercel), então
    // otimizar só somava Fast Origin Transfer + cobrança de Image Optimization.
    // Com unoptimized, o next/image carrega direto da fonte, sem passar pela origem.
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "raw.githubusercontent.com",
        pathname: "/PokeAPI/sprites/**"
      },
      {
        // Supabase Storage — avatars, itens de shop, badges, sticker packs
        protocol: "https",
        hostname: "fwxqywivezsixamietps.supabase.co",
        pathname: "/storage/v1/object/public/**"
      }
    ]
  },
  experimental: {
    serverActions: {
      // Aumenta de 1MB (padrão) para 12MB para suportar imagens de alta resolução
      bodySizeLimit: "12mb",
    }
  }
};

export default nextConfig;
