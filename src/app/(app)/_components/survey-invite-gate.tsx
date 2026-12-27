"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { InviteModal } from "../amigo-oculto/_components/invite-modal";
import { SURVEY_INVITE_IMAGE, SURVEY_SEEN_KEY } from "@/lib/season2-survey";
import { hasAccountSeen, markAccountSeen } from "./account-seen";

// Convite da pesquisa da Temporada 2: uma vez por conta, fora da própria página.
export function SurveyInviteGate() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (pathname.startsWith("/pesquisa")) { setShow(false); return; }
    let t: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    hasAccountSeen(SURVEY_SEEN_KEY).then((seen) => { if (!seen && !cancelled) t = setTimeout(() => setShow(true), 2500); });
    return () => { cancelled = true; clearTimeout(t); };
  }, [pathname]);
  if (!show) return null;
  const close = () => { markAccountSeen(SURVEY_SEEN_KEY); setShow(false); };
  return <InviteModal onClose={close} href="/pesquisa" image={SURVEY_INVITE_IMAGE} alt="Liga Zikachu, Temporada 2: participe da pesquisa! O Professor Enguiça está analisando os resultados da Temporada 1 e precisa da sua ajuda para evoluir a liga." label="Responder à pesquisa da Temporada 2" snow={false} emojis={["🧪", "⚡", "📋", "✨", "🧪", "⚡"]} />;
}
