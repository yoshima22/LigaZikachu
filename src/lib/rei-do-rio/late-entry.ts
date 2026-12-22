// Exceção ÚNICA: o Alan não conseguiu se inscrever na Semana 3; pode se inscrever e montar o time até 21/12/2026 23:30 (Brasília),
// mesmo com a edição já travada. Expira sozinha; pode ser apagada depois.
const LATE = { editionId: "cmxnxqlwz0060kz08w0xayyyn", playerId: "cmpugqje90002jx04pcqujgix", until: "2026-12-21T23:30:00-03:00" };

export const LATE_ENTRY_UNTIL = new Date(LATE.until);

export const isLateEntry = (editionId: string, playerId: string, phase: string, now = new Date()) =>
  phase === "LOCKED" && editionId === LATE.editionId && playerId === LATE.playerId && now < LATE_ENTRY_UNTIL;
