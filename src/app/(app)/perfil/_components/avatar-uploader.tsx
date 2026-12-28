"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ImagePlus, Loader2 } from "lucide-react";
import { adaptAvatarUploadAction, createAvatarUploadAction, saveAvatarAction } from "../actions";

const MB = 1024 * 1024;
const MAX_ANIMATED = 15 * MB;
const MAX_STATIC = 40 * MB;
const CANVAS_SIZE = 512;

type Ready = { dataUrl: string; changes: string[]; before: string; after: string };
type State =
  | { step: "working"; message: string }
  | { step: "ready" | "saving"; ready: Ready }
  | { step: "saved"; url: string }
  | { step: "error"; message: string };

const fmtSize = (bytes: number) => bytes >= MB ? `${(bytes / MB).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const dataUrlBytes = (url: string) => Math.round((url.length - url.indexOf(",") - 1) * 0.75);

// Foto parada: corta no centro e reduz no próprio navegador.
function cropToSquare(bitmap: ImageBitmap): string {
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(side, CANVAS_SIZE);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Seu navegador não conseguiu preparar a imagem.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/webp", 0.9); // navegador sem WebP devolve PNG, que o servidor também aceita
}

// GIF/WebP: o canvas perderia a animação, então quem adapta é o servidor.
async function adaptOnServer(file: File): Promise<string> {
  const target = await createAvatarUploadAction();
  if (!target.url) throw new Error(target.error ?? "Não consegui preparar o envio.");
  const sent = await fetch(target.url, { method: "PUT", headers: { "content-type": file.type }, body: file });
  if (!sent.ok) throw new Error("O envio falhou. Confira sua conexão e tente novamente.");
  const result = await adaptAvatarUploadAction();
  if (!result.dataUrl) throw new Error(result.error ?? "Não consegui adaptar este arquivo.");
  return result.dataUrl;
}

async function prepare(file: File): Promise<Ready> {
  const animated = file.type === "image/gif" || file.type === "image/webp";
  if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) throw new Error("Este arquivo não é uma imagem. Escolha uma foto ou um GIF.");
  if (file.size > (animated ? MAX_ANIMATED : MAX_STATIC)) {
    throw new Error(`Este arquivo tem ${fmtSize(file.size)}. O máximo é ${fmtSize(animated ? MAX_ANIMATED : MAX_STATIC)}${animated ? " para GIF e WebP" : ""}.`);
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Seu navegador não consegue abrir este formato (comum em fotos HEIC do iPhone). Envie em JPG, PNG, WebP ou GIF.");
  }
  try {
    const { width, height } = bitmap;
    const dataUrl = animated ? await adaptOnServer(file) : cropToSquare(bitmap);
    const changes: string[] = [];
    if (width !== height) changes.push("Cortamos as sobras para ficar quadrada, mantendo o centro");
    if (Math.min(width, height) > CANVAS_SIZE) changes.push("Reduzimos o tamanho para o ideal do perfil");
    if (dataUrlBytes(dataUrl) < file.size * 0.9) changes.push("Deixamos o arquivo mais leve");
    return { dataUrl, changes, before: `${width}×${height} · ${fmtSize(file.size)}`, after: fmtSize(dataUrlBytes(dataUrl)) };
  } finally {
    bitmap.close();
  }
}

export function AvatarUploader({ currentUrl, onSaved }: { currentUrl: string; onSaved: (url: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const job = useRef(0); // ignora o resultado de um arquivo que a pessoa já cancelou
  const [state, setState] = useState<State | null>(null);
  const isOpen = state !== null;

  useEffect(() => {
    if (isOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [isOpen]);

  const saving = state?.step === "saving";
  const close = () => { if (saving) return; job.current++; setState(null); };
  const chooseFile = () => input.current?.click();

  async function handleFile(file?: File) {
    if (!file) return;
    const id = ++job.current;
    const animated = file.type === "image/gif" || file.type === "image/webp";
    setState({ step: "working", message: animated ? "Enviando e ajustando sua imagem. GIFs maiores podem levar alguns segundos." : "Cortando e ajustando o tamanho da sua foto." });
    try {
      const ready = await prepare(file);
      if (job.current === id) setState({ step: "ready", ready });
    } catch (err) {
      if (job.current === id) setState({ step: "error", message: err instanceof Error ? err.message : "Não consegui carregar a imagem." });
    }
  }

  async function save(ready: Ready) {
    setState({ step: "saving", ready });
    try {
      const result = await saveAvatarAction(ready.dataUrl);
      if (!result.avatarUrl) { setState({ step: "error", message: result.error ?? "Falha ao salvar a foto." }); return; }
      setState({ step: "saved", url: result.avatarUrl });
      onSaved(result.avatarUrl);
    } catch {
      setState({ step: "error", message: "Falha ao salvar a foto. Confira sua conexão e tente novamente." });
    }
  }

  const primary = "flex-1 rounded-xl bg-[#FFCB05] px-4 py-2.5 text-sm font-black text-slate-950 hover:brightness-110 disabled:opacity-60";
  const secondary = "flex-1 rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-60";

  return (
    <div className="mb-2 flex items-center gap-4 rounded-2xl border border-border bg-slate-950/50 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {currentUrl ? <img key={currentUrl} src={currentUrl} alt="Sua foto atual" className="h-20 w-20 shrink-0 rounded-full border-2 border-[#FFCB05]/40 object-cover" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
        : <span className="grid h-20 w-20 shrink-0 place-items-center rounded-full border-2 border-dashed border-slate-600 text-slate-500"><ImagePlus size={26} /></span>}
      <div className="min-w-0 space-y-2">
        <input ref={input} type="file" accept="image/*" aria-label="Escolher foto de perfil" className="hidden" onChange={(e) => { void handleFile(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" onClick={chooseFile} className="inline-flex items-center gap-2 rounded-xl bg-[#FFCB05] px-4 py-2 text-xs font-black text-slate-950 hover:brightness-110"><ImagePlus size={15} /> Escolher foto ou GIF</button>
        <p className="text-[11px] leading-relaxed text-slate-400">
          <b className="text-slate-200">Ideal:</b> imagem quadrada, a partir de 256×256, com o rosto ou personagem no centro. Aceita JPG, PNG, WebP e GIF animado de até 15 MB. Se estiver em outro tamanho ou formato, ajustamos para você.
        </p>
      </div>

      <dialog ref={dialog} onCancel={(e) => { e.preventDefault(); close(); }} aria-labelledby="avatar-dialog-title" className="m-auto w-[min(420px,calc(100vw-24px))] rounded-3xl border border-[#FFCB05]/30 bg-slate-950 p-6 text-center text-slate-200 shadow-2xl backdrop:bg-black/80 backdrop:backdrop-blur-sm">
        {state?.step === "working" && (
          <div role="status" className="space-y-4 py-4">
            <Loader2 size={52} className="mx-auto animate-spin text-[#FFCB05]" />
            <h3 id="avatar-dialog-title" className="text-lg font-black text-white">Ajustando sua imagem…</h3>
            <p className="text-sm text-slate-400">{state.message}</p>
            <button type="button" onClick={close} className="text-xs text-slate-400 underline underline-offset-4 hover:text-white">Cancelar</button>
          </div>
        )}
        {(state?.step === "ready" || state?.step === "saving") && (
          <div className="space-y-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={state.ready.dataUrl} alt="Prévia da nova foto" className="mx-auto h-36 w-36 rounded-full border-4 border-[#FFCB05]/60 object-cover shadow-[0_0_45px_rgba(255,203,5,.25)]" />
            <h3 id="avatar-dialog-title" className="text-lg font-black text-white">{state.ready.changes.length ? "Ajustamos sua imagem!" : "Sua imagem está perfeita!"}</h3>
            {state.ready.changes.length ? (
              <ul className="space-y-1.5 text-left text-sm text-slate-300">
                {state.ready.changes.map((c) => <li key={c} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />{c}</li>)}
              </ul>
            ) : <p className="text-sm text-slate-400">Ela já estava no formato certo, nada precisou ser corrigido.</p>}
            <p className="rounded-xl bg-slate-900 px-3 py-2 text-xs tabular-nums text-slate-400">{state.ready.before} → <b className="text-emerald-300">{state.ready.after}</b></p>
            <div className="flex gap-2">
              <button type="button" disabled={saving} onClick={chooseFile} className={secondary}>Escolher outra</button>
              <button type="button" disabled={saving} onClick={() => void save(state.ready)} className={primary}>{saving ? "Salvando…" : "Usar esta foto"}</button>
            </div>
            <button type="button" disabled={saving} onClick={close} className="text-xs text-slate-400 underline underline-offset-4 hover:text-white disabled:opacity-50">Cancelar</button>
          </div>
        )}
        {state?.step === "saved" && (
          <div role="status" className="space-y-4">
            <div className="relative mx-auto h-36 w-36">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={state.url} alt="Sua nova foto" className="h-36 w-36 rounded-full border-4 border-emerald-400 object-cover shadow-[0_0_45px_rgba(52,211,153,.35)]" />
              <span className="absolute bottom-1 right-1 grid h-9 w-9 place-items-center rounded-full bg-emerald-400 text-slate-950"><Check size={22} strokeWidth={3} /></span>
            </div>
            <h3 id="avatar-dialog-title" className="text-lg font-black text-white">Foto atualizada!</h3>
            <p className="text-sm text-slate-400">Sua nova foto já está no seu perfil.</p>
            <button type="button" onClick={close} className={`w-full ${primary}`}>Concluir</button>
          </div>
        )}
        {state?.step === "error" && (
          <div role="alert" className="space-y-4">
            <AlertTriangle size={48} className="mx-auto text-amber-400" />
            <h3 id="avatar-dialog-title" className="text-lg font-black text-white">Não deu para usar esta imagem</h3>
            <p className="text-sm text-slate-300">{state.message}</p>
            <div className="flex gap-2">
              <button type="button" onClick={close} className={secondary}>Fechar</button>
              <button type="button" onClick={chooseFile} className={primary}>Escolher outra</button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
