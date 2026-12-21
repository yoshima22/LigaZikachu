"use client";

// Erro só neste evento: mostra recuperação em vez de derrubar o app.
// O painel do admin guarda rascunho no navegador, então nada se perde.
export default function Zl27Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-3xl border border-amber-400/40 bg-slate-900/80 p-6 text-center text-white">
      <p className="text-4xl">🎇</p>
      <h2 className="mt-2 text-xl font-black">Algo deu errado na ZikaLoot 2027</h2>
      <p className="mt-2 text-sm text-white/70">Sua edição não salva fica guardada como rascunho neste navegador.</p>
      {error.digest && <p className="mt-1 text-xs text-white/40">Código: {error.digest}</p>}
      <button onClick={reset} className="mt-4 rounded-full bg-amber-400 px-5 py-2 font-bold text-amber-950">Tentar de novo</button>
    </div>
  );
}
