import type { CardId, PlayHint, SeatId } from './types';
import type { Game } from './Game';
import { ActionCard, EquipmentCard, type Card, type PlayParams } from './cards/Card';

function why(game: Game, seat: SeatId, card: Card, p: PlayParams): string | null {
  if (card instanceof ActionCard || card instanceof EquipmentCard) return card.validate(game, seat, p);
  return '지금 낼 수 없는 카드예요';
}

function valid(game: Game, seat: SeatId, card: Card, p: PlayParams): boolean {
  return why(game, seat, card, p) === null;
}

/** turn 대기 중인 본인에게 낼 수 있는 카드와 대상. 아니면 [] */
export function playHints(game: Game, seat: SeatId): PlayHint[] {
  const p = game.pending();
  if (!p || p.kind !== 'turn' || p.seat !== seat) return [];
  const out: PlayHint[] = [];
  for (const card of game.seats[seat].hand) {
    const info = card.info;
    if (!info.needsTarget) {
      if (valid(game, seat, card, {})) out.push({ cardId: card.id, targets: null, targetCards: false });
      continue;
    }
    const targets = game.othersFrom(seat).filter(
      (t) =>
        valid(game, seat, card, { target: t }) ||
        (info.targetsCards && game.seats[t].equipment.some((e) => valid(game, seat, card, { target: t, targetCardId: e.id }))),
    );
    if (targets.length) out.push({ cardId: card.id, targets: targets.sort((a, b) => a - b), targetCards: info.targetsCards });
  }
  return out;
}

/** 내 턴에 손패 중 낼 수 없는 카드와 그 이유 (규칙이 거절할 때 쓰는 문장). 내 턴이 아니면 빈 객체 */
export function blockedReasons(game: Game, seat: SeatId): Record<CardId, string> {
  const p = game.pending();
  if (!p || p.kind !== 'turn' || p.seat !== seat) return {};
  const playable = new Set(playHints(game, seat).map((h) => h.cardId));
  const out: Record<CardId, string> = {};
  for (const card of game.seats[seat].hand) {
    if (playable.has(card.id)) continue;
    // 대상이 필요한 카드는 첫 번째 다른 사람 기준의 이유 (칼질 횟수·사거리처럼 대개 모두에게 같다)
    const first = game.othersFrom(seat)[0];
    const reason = card.info.needsTarget ? (first === undefined ? '대상이 없어요' : why(game, seat, card, { target: first })) : why(game, seat, card, {});
    out[card.id] = reason ?? '지금 낼 수 있는 대상이 없어요';
  }
  return out;
}
