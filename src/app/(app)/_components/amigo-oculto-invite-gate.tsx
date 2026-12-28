"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { InviteModal } from "../amigo-oculto/_components/invite-modal";
import { hasAccountSeen, markAccountSeen } from "./account-seen";

// Mostra o convite do Amigo Oculto uma vez por edição (por conta), fora da própria página do evento.
export function AmigoOcultoInviteGate({ editionId }: { editionId: string }) {
  const pathname = usePathname();
  const [show, setShow] = useState(false);
  const key = `ao-invite-seen-${editionId}`;
  useEffect(() => {
    if (pathname.startsWith("/amigo-oculto")) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    hasAccountSeen(key).then((seen) => { if (!seen && !cancelled) t = setTimeout(() => setShow(true), 1200); });
    return () => { cancelled = true; clearTimeout(t); };
  }, [pathname, key]);
  if (!show) return null;
  const close = () => { markAccountSeen(key); setShow(false); };
  return <InviteModal onClose={close} />;
}
