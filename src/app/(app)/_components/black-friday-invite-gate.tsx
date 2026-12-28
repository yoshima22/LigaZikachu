"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { InviteModal } from "../amigo-oculto/_components/invite-modal";
import { hasAccountSeen, markAccountSeen } from "./account-seen";
import { BF_INVITE_IMAGE } from "@/lib/black-friday-core";

const KEY = "bf-invite-seen-2026";

// Convite da Black Friday: uma vez por conta, fora da página do evento.
export function BlackFridayInviteGate() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (pathname.startsWith("/black-friday")) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    hasAccountSeen(KEY).then((seen) => { if (!seen && !cancelled) t = setTimeout(() => setShow(true), 2500); });
    return () => { cancelled = true; clearTimeout(t); };
  }, [pathname]);
  if (!show) return null;
  const close = () => { markAccountSeen(KEY); setShow(false); };
  return <InviteModal onClose={close} href="/black-friday" image={BF_INVITE_IMAGE} alt="Black Friday do Miauvadão: descontos na ZikaShop, pacotes de LC e sorteio de 1000 LC" label="Ver a Black Friday do Miauvadão" snow={false} emojis={["🖤", "💛", "🏷️", "⚡", "🎟️", "💛"]} />;
}
