/** Sorteia uniformemente entre as pedras disponíveis. */
export function selectRandomStone<T>(stones: readonly T[], random: () => number = Math.random): T {
  if (stones.length === 0) throw new Error("Nenhuma pedra de evolução disponível.");
  return stones[Math.min(stones.length - 1, Math.floor(random() * stones.length))];
}
