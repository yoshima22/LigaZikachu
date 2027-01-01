/**
 * Falas do Professor Enguiça sobre a Liga Semanal (puro).
 * A frase é escolhida pelo `seed`, então repetir a publicação não troca o texto.
 * O letreiro já começa com "Professor Enguiça informa:".
 */
import { hashStr } from "@/lib/league-pairing";

/** Anúncios que contam resultado: não aparecem para quem ativou "esconder resultados". */
export const SPOILER_TICKER_TYPES = ["WEEKLY_LEAGUE_BATTLE", "WEEKLY_LEAGUE_CHAMPION"];

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const pick = (lines: string[], seed: string) => upper(lines[hashStr(seed) % lines.length]);

export type NarratedFight = {
  id: string;
  slot: number;
  winner: string | null; // nulo = empate
  loser: string; // no empate, o outro treinador
  other: string;
  winnerSurvivors: number;
  damage: number;
  league: string;
  star?: { name: string; damage: number; kos: number } | null;
};

export function narrateFight(f: NarratedFight): string {
  const at = `na rodada ${f.slot} da ${f.league}`;
  if (!f.winner) return pick([
    `ninguém piscou! ${f.other} e ${f.loser} empataram ${at}. Meu cronômetro pediu demissão.`,
    `empate ${at}! ${f.other} e ${f.loser} saíram com um ponto cada e a mesma cara de quem queria três.`,
    `refiz a conta três vezes e deu empate mesmo: ${f.other} e ${f.loser} dividiram os pontos ${at}.`,
  ], f.id);
  const { winner: w, loser: l, winnerSurvivors: n } = f;
  const opening = n >= 5 ? pick([
    `passeio ${at}! ${w} venceu ${l} com ${n} mascotes ainda de pé.`,
    `alguém anotou a placa? ${w} atropelou ${l} ${at} e terminou com ${n} mascotes de pé.`,
    `${w} não deu espaço: vitória sobre ${l} ${at}, com ${n} sobreviventes.`,
  ], f.id) : n <= 1 ? pick([
    `no último suspiro! ${w} venceu ${l} ${at} com um único mascote em pé.`,
    `derrubei meu café! ${w} e ${l} foram até o fim ${at}, e ${w} venceu com o último mascote.`,
    `por um fio! Restou só um mascote, e ele era de ${w}. ${l} ficou no quase ${at}.`,
  ], f.id) : pick([
    `vitória de ${w} sobre ${l} ${at}, com ${n} mascotes de pé no fim.`,
    `${l} tentou de tudo, mas ${w} levou os três pontos ${at}, com ${n} sobreviventes.`,
    `meus instrumentos confirmam: ${w} superou ${l} ${at} e terminou com ${n} mascotes de pé.`,
  ], f.id);
  const s = f.star;
  const detail = s && s.kos >= 2 ? `${s.name} foi o nome da luta, com ${s.kos} nocautes!`
    : s && s.damage > 0 ? `Destaque para ${s.name}, com ${s.damage.toLocaleString("pt-BR")} de dano.`
    : `Foram ${f.damage.toLocaleString("pt-BR")} de dano somados.`;
  return `${opening} ${detail}`;
}

export function narrateChampions(champions: { name: string; league: string | null }[], seed: string): string {
  if (!champions[0].league) return pick([
    `a Liga Semanal tem dono! ${champions[0].name} terminou no topo da tabela. Palmas, e cuidado com os cabos!`,
    `conferi a tabela de cabeça para baixo e deu o mesmo: o título da Liga Semanal é de ${champions[0].name}!`,
  ], seed);
  return `Temos novos campeões! ${champions.map((c) => `${c.name} na ${c.league}`).join(", ").replace(/, ([^,]*)$/, " e $1")}. Parabéns, e abram suas caixas longe do meu laboratório!`;
}

export function narrateFightDay(date: string, modifier: string | undefined, seed: string): string {
  const today = modifier ? ` O modificador de hoje é ${modifier}.` : "";
  return pick([
    `é dia de Liga Semanal! Três rodadas, às 20h, 20h10 e 20h20.${today} Eu levo o binóculo.`,
    `as arenas da Liga Semanal estão acesas neste ${date}!${today} Trago os destaques assim que achar minhas anotações.`,
    `luvas, prancheta e café: está tudo pronto para as lutas da Liga Semanal.${today}`,
  ], seed);
}
