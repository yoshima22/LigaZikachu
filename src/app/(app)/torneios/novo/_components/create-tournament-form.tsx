"use client";

import type { ChangeEvent, FormEvent } from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { seasonForDate } from "@/lib/tournament-season";
import { createTournament, seedDefaultWeeks } from "../../actions";

export function CreateTournamentForm({ canCreateOnline, seasons }: {
  canCreateOnline: boolean;
  /** Vazio para quem não é admin: o torneio entra na temporada ativa. */
  seasons: { id: string; name: string; startDate: Date }[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [form, setForm] = useState({
    name: "",
    slug: "",
    edition: "",
    description: "",
    format: canCreateOnline ? "ONLINE" : "IN_PERSON",
    startDate: "",
    endDate: "",
    maxPlayers: "",
    matchesPerPlayer: "4",
    requiresDeckSubmission: "true",
    mascotMissionEnabled: false,
    enguicaContractsEnabled: false,
    registrationOpensAt: "",
    registrationClosesAt: ""
  });

  // Enquanto o admin não escolhe, a temporada acompanha a data de início.
  const [pickedSeasonId, setPickedSeasonId] = useState<string | null>(null);
  const seasonId = pickedSeasonId
    ?? seasonForDate(seasons, form.startDate ? new Date(form.startDate) : new Date())?.id
    ?? "";

  function handleChange(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name, value, type } = e.target;
    const nextValue = type === "checkbox" ? (e.target as HTMLInputElement).checked : value;
    setForm((prev) => ({ ...prev, [name]: nextValue }));

    // Auto-gerar slug a partir do nome
    if (name === "name") {
      const slug = value
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      setForm((prev) => ({ ...prev, slug }));
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createTournament({
        name: form.name,
        slug: form.slug,
        edition: form.edition || null,
        description: form.description || null,
        format: form.format as "ONLINE" | "IN_PERSON",
        startDate: form.startDate ? new Date(form.startDate).toISOString() : new Date().toISOString(),
        endDate: form.endDate ? new Date(form.endDate).toISOString() : null,
        maxPlayers: form.maxPlayers ? parseInt(form.maxPlayers, 10) : null,
        matchesPerPlayer: form.matchesPerPlayer ? parseInt(form.matchesPerPlayer, 10) : null,
        requiresDeckSubmission: form.format === "ONLINE" ? form.requiresDeckSubmission === "true" : false,
        mascotMissionEnabled: canCreateOnline && form.format === "ONLINE" && form.mascotMissionEnabled,
        enguicaContractsEnabled: canCreateOnline && form.format === "ONLINE" && form.enguicaContractsEnabled,
        registrationOpensAt: form.registrationOpensAt
          ? new Date(form.registrationOpensAt).toISOString()
          : null,
        registrationClosesAt: form.registrationClosesAt
          ? new Date(form.registrationClosesAt).toISOString()
          : null,
        seasonId: canCreateOnline ? seasonId || null : undefined
      });

      if (result.error) {
        toast.error(result.error);
        return;
      }

      if (result.slug && result.id) {
        if (form.format === "ONLINE") {
          await seedDefaultWeeks(result.id);
        }
        toast.success("Torneio criado com sucesso!");
        router.push(`/torneios/${result.slug}`);
      }
    });
  }

  const inputCls =
    "w-full rounded-lg border border-border bg-slate-900/60 px-3 py-2 text-sm text-slate-200 placeholder-slate-500 focus:border-[#FFCB05]/50 focus:outline-none focus:ring-1 focus:ring-[#FFCB05]/30 transition-colors";
  const labelCls = "block text-xs font-medium text-slate-400 mb-1";

  return (
    <form onSubmit={handleSubmit} className="space-y-5 max-w-2xl">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="format" className={labelCls}>Tipo de campeonato</label>
          <select id="format" name="format" value={form.format} onChange={handleChange} className={inputCls}>
            {canCreateOnline && <option value="ONLINE">Online - exige decklist previa</option>}
            <option value="IN_PERSON">Presencial - resultado direto</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Online usa envio e bloqueio de decklists. Presencial confirma resultado no reporte.
          </p>
        </div>
        <div>
          <label htmlFor="matchesPerPlayer" className={labelCls}>Partidas por jogador presencial</label>
          <input id="matchesPerPlayer" name="matchesPerPlayer" type="number" min="1" max="12"
            value={form.matchesPerPlayer} onChange={handleChange} disabled={form.format !== "IN_PERSON"}
            className={inputCls} />
          <p className="mt-1 text-xs text-slate-500">Com numero impar de jogadores, escolha valor par para evitar BYE.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="name" className={labelCls}>Nome *</label>
          <input id="name" name="name" value={form.name} onChange={handleChange} required
            placeholder="Ex: 3ª Edição Liga Zikachu" className={inputCls} />
        </div>
        <div>
          <label htmlFor="slug" className={labelCls}>Slug *</label>
          <input id="slug" name="slug" value={form.slug} onChange={handleChange} required
            placeholder="ex-3a-edicao-liga" className={inputCls} />
          <p className="mt-1 text-xs text-slate-500">Auto-preenchido. Usado na URL.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="edition" className={labelCls}>Edição</label>
          <input id="edition" name="edition" value={form.edition} onChange={handleChange}
            placeholder="Ex: 3ª edição" className={inputCls} />
        </div>
        <div>
          <label htmlFor="maxPlayers" className={labelCls}>Máximo de jogadores</label>
          <input id="maxPlayers" name="maxPlayers" type="number" min="2" max="256"
            value={form.maxPlayers} onChange={handleChange} placeholder="Ex: 8" className={inputCls} />
        </div>
      </div>

      <div>
        <label htmlFor="description" className={labelCls}>Descrição</label>
        <textarea id="description" name="description" value={form.description}
          onChange={handleChange} rows={3} placeholder="Descrição do torneio..."
          className={inputCls + " resize-none"} />
      </div>

      {canCreateOnline && form.format === "ONLINE" && (
        <div className="space-y-3">
        <label className="flex items-start gap-3 rounded-xl border border-emerald-400/25 bg-emerald-500/5 p-4">
          <input
            type="checkbox"
            name="mascotMissionEnabled"
            checked={form.mascotMissionEnabled}
            onChange={handleChange}
            className="mt-0.5 h-4 w-4 accent-emerald-400"
          />
          <span>
            <span className="block text-sm font-semibold text-emerald-200">Ativar Missão de Mascote</span>
            <span className="mt-1 block text-xs leading-5 text-slate-400">
              Permite vincular um mascote ao deck de cada dia e validar automaticamente a espécie ou linha evolutiva. Apenas administradores podem ativar este recurso.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-cyan-400/25 bg-cyan-500/5 p-4">
          <input
            type="checkbox"
            name="enguicaContractsEnabled"
            checked={form.enguicaContractsEnabled}
            onChange={handleChange}
            className="mt-0.5 h-4 w-4 accent-cyan-400"
          />
          <span>
            <span className="block text-sm font-semibold text-cyan-200">Ativar Contratos do Professor Enguiça</span>
            <span className="mt-1 block text-xs leading-5 text-slate-400">
              Após o bloqueio dos decks, um admin sorteia um desafio geral compartilhado por todos. Apenas administradores podem habilitar este recurso.
            </span>
          </span>
        </label>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="startDate" className={labelCls}>Data de início *</label>
          <input id="startDate" name="startDate" type="datetime-local" value={form.startDate}
            onChange={handleChange} required className={inputCls} />
        </div>
        <div>
          <label htmlFor="endDate" className={labelCls}>Data de fim</label>
          <input id="endDate" name="endDate" type="datetime-local" value={form.endDate}
            onChange={handleChange} className={inputCls} />
        </div>
      </div>

      {seasons.length > 0 && (
        <div>
          <label htmlFor="seasonId" className={labelCls}>Temporada</label>
          <select id="seasonId" value={seasonId} onChange={(e) => setPickedSeasonId(e.target.value)} className={inputCls}>
            {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
            <option value="">Sem temporada</option>
          </select>
          <p className="mt-1 text-xs text-slate-500">
            Sugerida pela data de início. As partidas contam no ranking da temporada escolhida; dá para trocar depois no painel do torneio.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="registrationOpensAt" className={labelCls}>Inscrições abertas em</label>
          <input id="registrationOpensAt" name="registrationOpensAt" type="datetime-local"
            value={form.registrationOpensAt} onChange={handleChange} className={inputCls} />
        </div>
        <div>
          <label htmlFor="registrationClosesAt" className={labelCls}>Inscrições encerram em</label>
          <input id="registrationClosesAt" name="registrationClosesAt" type="datetime-local"
            value={form.registrationClosesAt} onChange={handleChange} className={inputCls} />
        </div>
      </div>

      <p className="text-xs text-slate-500 bg-slate-900/40 rounded-lg px-3 py-2 border border-border">
        As 8 semanas com modos do regulamento serão geradas automaticamente após criar o torneio.
      </p>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Criando..." : "Criar Torneio"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
