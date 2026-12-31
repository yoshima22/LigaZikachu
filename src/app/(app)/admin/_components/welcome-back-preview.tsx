"use client";

import { useCallback, useState } from "react";
import { WelcomeBackModal } from "@/app/(app)/_components/welcome-back-modal";
import { WELCOME_BACK_SCHEDULE } from "@/lib/welcome-back-pass";

export function WelcomeBackPreview() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2 text-sm font-semibold text-violet-200 hover:bg-violet-500/20">
        🎁 Ver banner de retorno + passe
      </button>
      {open && <WelcomeBackModal preview schedule={WELCOME_BACK_SCHEDULE} onClose={close} />}
    </>
  );
}
