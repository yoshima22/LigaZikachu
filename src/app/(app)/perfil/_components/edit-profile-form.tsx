"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { activateAccountStandby, setCasualModeAction, setSeasonModeAction, updateOwnPassword, updatePlayerProfile } from "../actions";
import { AvatarUploader } from "./avatar-uploader";
import { MIN_WEEKLY_LEAGUE_MASCOTS } from "@/app/(app)/combates/liga-semanal/constants";
import { readDesktopChatPreference, writeDesktopChatPreference } from "@/lib/desktop-chat-preference";

interface EditProfileFormProps {
  player: {
    displayName: string;
    ptcglNick: string | null;
    popId: string | null;
    avatarUrl: string | null;
    standbyUntil: Date | string | null;
    casualMode: boolean;
    seasonMode: boolean;
    mascotSpritePreference: string | null;
    megaSpritePreference: string | null;
    nameChangeCount?: number;
    disableProfileIntro?: boolean;
  };
}

export function EditProfileForm({ player }: EditProfileFormProps) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(player.displayName);
  const [ptcglNick, setPtcglNick] = useState(player.ptcglNick ?? "");
  const [popId, setPopId] = useState(player.popId ?? "");
  const [avatarUrl, setAvatarUrl] = useState(player.avatarUrl ?? "");
  const [mascotSpritePreference, setMascotSpritePreference] = useState(player.mascotSpritePreference === "STATIC" ? "STATIC" : "ANIMATED");
  const [megaSpritePreference, setMegaSpritePreference] = useState(player.megaSpritePreference === "STATIC" ? "STATIC" : "ANIMATED");
  const [disableProfileIntro, setDisableProfileIntro] = useState(Boolean(player.disableProfileIntro));
  const [loading, setLoading] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [standbyLoading, setStandbyLoading] = useState(false);
  const [standbyDays, setStandbyDays] = useState<7 | 14 | 30 | 60 | 90>(7);
  const [casualMode, setCasualMode] = useState(player.casualMode);
  const nameLocked = (player.nameChangeCount ?? 0) >= 1;
  const [casualLoading, setCasualLoading] = useState(false);
  const [seasonMode, setSeasonMode] = useState(player.seasonMode);
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [desktopChatEnabled, setDesktopChatEnabled] = useState(true);

  useEffect(() => {
    setDesktopChatEnabled(readDesktopChatPreference());
  }, []);

  function handleDesktopChatToggle(enabled: boolean) {
    setDesktopChatEnabled(enabled);
    writeDesktopChatPreference(enabled);
    toast.success(enabled ? "Chat lateral ativado neste computador." : "Chat lateral desativado neste computador.");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await updatePlayerProfile({
        displayName,
        ptcglNick: ptcglNick || undefined,
        popId: popId || undefined,
        avatarUrl: avatarUrl || undefined,
        mascotSpritePreference: mascotSpritePreference as "ANIMATED" | "STATIC",
        megaSpritePreference: megaSpritePreference as "ANIMATED" | "STATIC",
        disableProfileIntro,
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Perfil atualizado!");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordLoading(true);
    try {
      const result = await updateOwnPassword({
        currentPassword,
        newPassword,
        confirmPassword
      });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Senha atualizada.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar senha");
    } finally {
      setPasswordLoading(false);
    }
  }

  async function handleStandbySubmit(e: React.FormEvent) {
    e.preventDefault();
    setStandbyLoading(true);
    try {
      const result = await activateAccountStandby({ days: standbyDays });
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Conta colocada em standby.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao ativar standby");
    } finally {
      setStandbyLoading(false);
    }
  }

  async function handleSeasonToggle(enabled: boolean) {
    setSeasonLoading(true);
    try {
      let result = await setSeasonModeAction(enabled);
      if (result.requiresConfirm) {
        const parts = [
          "Mascotes, ovos e itens de outras temporadas ficam invisíveis, sem sair da sua conta. Títulos, molduras e banners continuam aparecendo.",
          result.expeditions
            ? `${result.expeditions} expedição(ões) em andamento com mascotes de outras temporadas serão CANCELADAS, sem recompensa.`
            : "Nenhuma expedição sua precisa ser cancelada.",
          "Uma Liga Semanal já em andamento continua com todos os seus mascotes até o fim dela.",
        ];
        const owned = result.seasonMascots ?? 0;
        if (owned < MIN_WEEKLY_LEAGUE_MASCOTS) parts.push(`A Liga Semanal exige ${MIN_WEEKLY_LEAGUE_MASCOTS} mascotes e você tem ${owned} desta temporada: até completar, você fica fora das próximas edições.`);
        if (!window.confirm(`Ativar o modo temporada atual?\n\n• ${parts.join("\n• ")}\n\nDeseja continuar?`)) return;
        result = await setSeasonModeAction(true, true);
      }
      if (result.error) { toast.error(result.error); return; }
      setSeasonMode(enabled);
      toast.success(enabled ? "Modo temporada atual ativado." : "Modo temporada atual desativado. Seus mascotes e itens voltaram a aparecer.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao mudar o modo temporada.");
    } finally {
      setSeasonLoading(false);
    }
  }

  async function handleCasualToggle(enabled: boolean) {
    setCasualLoading(true);
    try {
      if (!enabled) {
        const result = await setCasualModeAction(false);
        if (result?.error) { toast.error(result.error); return; }
        setCasualMode(false);
        toast.success("Modo Casual desativado.");
        return;
      }

      const check = await setCasualModeAction(true);
      if (check?.error) { toast.error(check.error); return; }

      if (check?.requiresConfirm) {
        const parts: string[] = [];
        if (check.arenaTeamCount) {
          parts.push(`${check.arenaTeamCount} equipe(s) na Arena Z — cofres serão coletados quando possível e times retirados (cofres bloqueados por lock PvP serão abandonados)`);
        }
        if (check.syncTeamCount) {
          parts.push(`${check.syncTeamCount} dupla(s) no Desafio Sincronizado — serão canceladas e os tickets devolvidos`);
        }
        const ok = window.confirm(
          `Ativar o Modo Casual vai remover:\n\n• ${parts.join("\n• ")}\n\nDeseja continuar?`
        );
        if (!ok) return;

        const result = await setCasualModeAction(true, true);
        if (result?.error) { toast.error(result.error); return; }
        setCasualMode(true);
        toast.success("Modo Casual ativado. Times e duplas removidos.");
      } else {
        setCasualMode(true);
        toast.success("Modo Casual ativado.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar Modo Casual");
    } finally {
      setCasualLoading(false);
    }
  }

  const standbyUntil = player.standbyUntil ? new Date(player.standbyUntil) : null;
  const standbyActive = !!standbyUntil && standbyUntil > new Date();

  return (
    <div className="grid gap-6 lg:grid-cols-2">
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Nome de exibicao
        </label>
        <Input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
          maxLength={60}
          disabled={nameLocked}
          className="bg-slate-900/70 border-border text-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
        />
        <p className="mt-1 text-[11px] text-slate-500">
          {nameLocked
            ? "Você já usou sua troca de nome. Peça a um admin para liberar outra."
            : "Atenção: você só pode trocar o nome de exibição uma vez. Seu nick do PTCG Live aparece ao lado do nome para identificar sua conta."}
        </p>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Nickname Pokemon TCG Live
        </label>
        <Input
          value={ptcglNick}
          onChange={(e) => setPtcglNick(e.target.value)}
          maxLength={60}
          placeholder="Seu nick no jogo..."
          className="bg-slate-900/70 border-border text-slate-100"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Play! Pokémon ID (PopID)
        </label>
        <Input
          value={popId}
          onChange={(e) => setPopId(e.target.value)}
          maxLength={30}
          placeholder="Ex: B1234567 (opcional)"
          className="bg-slate-900/70 border-border text-slate-100"
        />
        <p className="mt-1 text-[11px] text-slate-500">
          Seu ID nos torneios oficiais Pokémon Play! — opcional, apenas para referência.
        </p>
      </div>

      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Foto de perfil
        </label>
        <AvatarUploader currentUrl={avatarUrl} onSaved={(url) => { setAvatarUrl(url); router.refresh(); }} />
        <Input
          value={avatarUrl}
          onChange={(e) => setAvatarUrl(e.target.value)}
          placeholder="Ou cole o endereço (URL) de uma imagem e salve as alterações"
          className="bg-slate-900/70 border-border text-slate-100"
        />
      </div>

      <div className="space-y-3 rounded-2xl border border-border bg-slate-950/50 p-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Visual dos mascotes</h3>
          <p className="mt-1 text-xs text-slate-500">
            Escolha se prefere sprites animados ou imagens estaticas ao navegar pelo jogo.
          </p>
        </div>

        <SpritePreferenceToggle
          label="Mascotes em geral"
          description="Vale para mascotes comuns, raros, lendarios e formas normais."
          value={mascotSpritePreference}
          onChange={setMascotSpritePreference}
        />

        <SpritePreferenceToggle
          label="Mega evolucoes"
          description="Controle separado para as formas mega, que podem ter sprites mais pesados."
          value={megaSpritePreference}
          onChange={setMegaSpritePreference}
        />

        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-slate-900/40 px-3 py-2.5">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-200">Animação de intro dos perfis</p>
            <p className="text-[11px] text-slate-500">A animação de entrada do título equipado ao abrir um perfil. Desligue para ver os perfis sem animação.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!disableProfileIntro}
            onClick={() => setDisableProfileIntro((v) => !v)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${!disableProfileIntro ? "bg-[#FFCB05]" : "bg-slate-600"}`}
          >
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${!disableProfileIntro ? "left-[22px]" : "left-0.5"}`} />
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Mensagens durante a navegação</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            No computador, exibe uma janela retrátil para conversas privadas e para o Chat Geral enquanto você navega pelo site. No celular, as mensagens continuam somente nas páginas atuais.
          </p>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-300">{desktopChatEnabled ? "Chat lateral ativo" : "Mensagens apenas na página central"}</span>
          <button
            type="button"
            onClick={() => handleDesktopChatToggle(!desktopChatEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${desktopChatEnabled ? "bg-cyan-500" : "bg-slate-700"}`}
            aria-checked={desktopChatEnabled}
            aria-label="Ativar chat lateral no computador"
            role="switch"
          >
            <span className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${desktopChatEnabled ? "translate-x-5" : "translate-x-0"}`} />
          </button>
        </div>
        <p className="text-[10px] text-slate-500">Esta preferência é salva somente neste navegador para não aumentar o consumo de dados da conta.</p>
      </div>

      <Button type="submit" disabled={loading}>
        {loading ? "Salvando..." : "Salvar alteracoes"}
      </Button>
    </form>

    <div className="space-y-4">
    <form onSubmit={handlePasswordSubmit} className="space-y-4 rounded-2xl border border-border bg-slate-950/50 p-4">
      <div>
        <h3 className="text-sm font-semibold text-white">Trocar senha</h3>
        <p className="mt-1 text-xs text-slate-500">Use pelo menos 8 caracteres.</p>
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Senha atual
        </label>
        <Input
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          type="password"
          minLength={8}
          required
        />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Nova senha
        </label>
        <Input
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          type="password"
          minLength={8}
          maxLength={72}
          required
        />
      </div>
      <div>
        <label className="mb-1.5 block text-xs font-medium uppercase tracking-widest text-slate-500">
          Confirmar nova senha
        </label>
        <Input
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          type="password"
          minLength={8}
          maxLength={72}
          required
        />
      </div>
      <Button type="submit" disabled={passwordLoading}>
        {passwordLoading ? "Salvando..." : "Atualizar senha"}
      </Button>
    </form>

    <form onSubmit={handleStandbySubmit} className="space-y-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
      <div>
        <h3 className="text-sm font-semibold text-amber-100">Desativar conta temporariamente</h3>
        <p className="mt-1 text-xs leading-relaxed text-amber-100/70">
          Use quando ficar alguns dias afastado. Durante o standby sua conta nao entra na Liga Semanal e seus mascotes nao perdem fome/felicidade. Depois de ativar, nao e possivel cancelar antes da data.
        </p>
      </div>
      {standbyActive ? (
        <div className="rounded-xl border border-amber-500/30 bg-slate-950/50 p-3 text-xs text-amber-100">
          Standby ativo ate {standbyUntil.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}.
        </div>
      ) : (
        <>
          <label className="block text-xs font-medium uppercase tracking-widest text-slate-500">
            Periodo
          </label>
          <select
            value={standbyDays}
            onChange={(event) => setStandbyDays(Number(event.target.value) as 7 | 14 | 30 | 60 | 90)}
            className="w-full rounded-xl border border-border bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            {[7, 14, 30, 60, 90].map((days) => (
              <option key={days} value={days}>{days} dias</option>
            ))}
          </select>
          <Button type="submit" disabled={standbyLoading} className="border-amber-500/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20">
            {standbyLoading ? "Ativando..." : "Ativar standby"}
          </Button>
        </>
      )}
    </form>
    <div className="rounded-2xl border border-sky-500/30 bg-slate-950/50 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-white">Modo temporada atual</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          Você passa a ver e usar só os mascotes, ovos e itens desta temporada. Os das outras ficam guardados e voltam quando você desligar. ZC, LC, passe de batalha, títulos, molduras e banners não mudam. A tag da temporada aparece ao lado do seu nome nas ligas e eventos que começarem com o modo ligado.
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-300">{seasonMode ? "Modo temporada ativo" : "Modo temporada inativo"}</span>
        <button
          type="button"
          disabled={seasonLoading}
          onClick={() => handleSeasonToggle(!seasonMode)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${seasonMode ? "bg-sky-500" : "bg-slate-700"}`}
          aria-checked={seasonMode}
          aria-label="Modo temporada atual"
          role="switch"
        >
          <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${seasonMode ? "translate-x-5" : "translate-x-0"}`} />
        </button>
      </div>
    </div>
    <div className="rounded-2xl border border-slate-700/50 bg-slate-950/50 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-white">Modo Casual</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">
          No Modo Casual voce continua jogando, mas fica fora das Ligas Semanais, batalhas na Arena Z nao movimentam cofres nem geram cooldown para nenhum dos envolvidos, e voce nao pode participar do Desafio Sincronizado. Uma tag &quot;Casual&quot; aparece para todos na arena.
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-slate-300">{casualMode ? "Modo Casual ativo" : "Modo Casual inativo"}</span>
        <button
          type="button"
          disabled={casualLoading}
          onClick={() => handleCasualToggle(!casualMode)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:opacity-50 ${casualMode ? "bg-sky-500" : "bg-slate-700"}`}
          aria-checked={casualMode}
          role="switch"
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${casualMode ? "translate-x-5" : "translate-x-0"}`}
          />
        </button>
      </div>
    </div>
    </div>
    </div>
  );
}

function SpritePreferenceToggle({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: "ANIMATED" | "STATIC") => void;
}) {
  const isAnimated = value !== "STATIC";

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 shadow-inner shadow-black/20">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-200">{label}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">{description}</p>
        </div>
        <div className="grid w-full grid-cols-2 overflow-hidden rounded-lg border border-slate-700 bg-slate-900/80 p-1 text-[10px] font-bold uppercase tracking-wide sm:w-56">
          <button
            type="button"
            aria-pressed={!isAnimated}
            onClick={() => onChange("STATIC")}
            className={[
              "rounded-md px-3 py-2 transition",
              !isAnimated
                ? "bg-[#FFCB05] text-slate-950 shadow shadow-[#FFCB05]/20"
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200",
            ].join(" ")}
          >
            Fixo
          </button>
          <button
            type="button"
            aria-pressed={isAnimated}
            onClick={() => onChange("ANIMATED")}
            className={[
              "rounded-md px-3 py-2 transition",
              isAnimated
                ? "bg-[#FFCB05] text-slate-950 shadow shadow-[#FFCB05]/20"
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-200",
            ].join(" ")}
          >
            Animado
          </button>
        </div>
      </div>
    </div>
  );
}
