import type { AttackSource, CharacterId, SeatId } from '../types';
import type { Game } from '../Game';
import { Character, type AbilityParams } from './Character';

class Tom extends Character {
  readonly id = 'tom';
  readonly name = '요리사 톰';
  readonly maxHp = 4;
  readonly text = '럼주로 체력 2를 회복해요.';
  rumHeal(): number {
    return 2;
  }
}
class Margo extends Character {
  readonly id = 'margo';
  readonly name = '앵무새 주인 마고';
  readonly maxHp = 3;
  readonly text = '내 턴 시작 시 다른 1명의 손패 중 무작위 1장을 몰래 보고, 원하면 내 손패 1장과 바꿔요.';
  onTurnStartBeforeDraw(game: Game, me: SeatId): void {
    const candidates = game.othersFrom(me).filter((s) => game.seats[s].hand.length > 0);
    if (candidates.length === 0) return;
    game.pushInput({ kind: 'peekTarget', seat: me }, (a) => {
      if (a.type !== 'chooseSeat' || !candidates.includes(a.target)) return '손패가 있는 다른 사람을 골라 주세요';
      const target = a.target;
      const hand = game.seats[target].hand;
      const card = hand[game.rng.int(hand.length)];
      game.emit({ type: 'peek', seat: me, target, card: card.toView(), visibleTo: [me] });
      if (game.seats[me].hand.length === 0) return null;
      // 바꿀지: respond로 내 손패 1장(바꾸기) 또는 0장(그대로)
      game.pushInput({ kind: 'peekSwap', seat: me, target, card: card.toView() }, (b) => {
        if (b.type !== 'respond' || b.cardIds.length > 1) return '바꿀 내 손패 1장을 고르거나 그대로 두세요';
        if (b.cardIds.length === 0) return null;
        const mine = game.seats[me].hand.find((c) => c.id === b.cardIds[0]);
        if (!mine) return '내 손패에서 골라 주세요';
        game.removeFromHand(me, mine.id);
        game.removeFromHand(target, card.id);
        game.seats[me].hand.push(card);
        game.seats[target].hand.push(mine);
        const involved = [me, target];
        const others = game.seats.map((s) => s.seat).filter((s) => !involved.includes(s));
        game.emit({ type: 'ability', seat: me, character: 'margo' });
        game.emit({ type: 'steal', from: target, to: me, card: null, visibleTo: others });
        game.emit({ type: 'steal', from: target, to: me, card: card.toView(), visibleTo: involved });
        game.emit({ type: 'steal', from: me, to: target, card: null, visibleTo: others });
        game.emit({ type: 'steal', from: me, to: target, card: mine.toView(), visibleTo: involved });
        return null;
      });
      return null;
    });
  }
}
class Lou extends Character {
  readonly id = 'lou';
  readonly name = '밀수꾼 루';
  readonly maxHp = 4;
  readonly text = '뽑기 단계의 첫 장을 버린 카드 더미 맨 위에서 가져올 수 있어요.';
  offersDiscardDraw(): boolean {
    return true;
  }
}
class Derrick extends Character {
  readonly id = 'derrick';
  readonly name = '포수 데릭';
  readonly maxHp = 4;
  readonly text = '칼질 2장을 함께 버려 포격 효과를 낼 수 있어요. (턴당 1번)';
  canUseAbility(game: Game, me: SeatId, { cardIds }: AbilityParams): string | null {
    if (game.abilityUsedThisTurn) return '능력은 한 턴에 한 번만 쓸 수 있어요';
    const cards = game.cardsInHand(me, cardIds, 'slash');
    if (!cards || cards.length !== 2) return '칼질 2장을 골라 주세요';
    return null;
  }
  useAbility(game: Game, me: SeatId, { cardIds }: AbilityParams): void {
    game.abilityUsedThisTurn = true;
    for (const id of cardIds) game.discardCard(game.removeFromHand(me, id)!);
    game.cannonade(me);
  }
}
class Orso extends Character {
  readonly id = 'orso';
  readonly name = '갑판장 오르소';
  readonly maxHp = 5;
  readonly text = '손패 한도가 체력 +2예요.';
  handLimitBonus(): number {
    return 2;
  }
}
class Nico extends Character {
  readonly id = 'nico';
  readonly name = '손버릇 나쁜 니코';
  readonly maxHp = 3;
  readonly text = '칼질을 하면 맞았든 피했든 그 사람의 손패 1장을 무작위로 가져와요.';
  onSlashResolved(game: Game, me: SeatId, victim: SeatId): void {
    const v = game.seats[victim];
    if (!v.alive || v.hand.length === 0 || !game.seats[me].alive) return;
    const card = v.hand.splice(game.rng.int(v.hand.length), 1)[0];
    game.seats[me].hand.push(card);
    const involved = [me, victim];
    game.emit({ type: 'ability', seat: me, character: 'nico' });
    game.emit({ type: 'steal', from: victim, to: me, card: null, visibleTo: game.seats.map((s) => s.seat).filter((s) => !involved.includes(s)) });
    game.emit({ type: 'steal', from: victim, to: me, card: card.toView(), visibleTo: involved });
  }
}
class Hanna extends Character {
  readonly id = 'hanna';
  readonly name = '닻지기 한나';
  readonly maxHp = 4;
  readonly text = '내 앞에 카드가 3장 이상이면 남이 나를 볼 때 거리 +1.';
  distanceBonusAgainstMe(game: Game, me: SeatId): number {
    return game.seats[me].equipment.length >= 3 ? 1 : 0;
  }
}
class Sila extends Character {
  readonly id = 'sila';
  readonly name = '노련한 항해사 실라';
  readonly maxHp = 3;
  readonly text = '판정할 때 2장을 뒤집고 하나를 골라요. 고르지 않은 카드는 손패로 가져와요.';
  judgeFlipCount(): 1 | 2 {
    return 2;
  }
  keepsUnusedJudgeCard(): boolean {
    return true;
  }
}
class Bibi extends Character {
  readonly id = 'bibi';
  readonly name = '화약 담당 비비';
  readonly maxHp = 4;
  readonly text = '화약통 판정 대상이 되면, 판정 없이 아무에게나 넘길 수 있어요.';
  passesKegFreely(): boolean {
    return true;
  }
}
class Bruno extends Character {
  readonly id = 'bruno';
  readonly name = '고집쟁이 브루노';
  readonly maxHp = 4;
  readonly text = '결투에서 상대는 매번 칼질을 2장씩 내야 해요.';
  duelSlashesRequiredFromOpponent(): number {
    return 2;
  }
}

// ───────────── 추가 캐릭터 ─────────────

const ONCE = '능력은 한 턴에 한 번만 쓸 수 있어요';

class Dorothy extends Character {
  readonly id = 'dorothy';
  readonly name = '선의 도로시';
  readonly maxHp = 3;
  readonly text = '럼주를 마시면 다른 1명도 체력 1을 같이 회복시킬 수 있어요. 내 턴에 1번, 손패 2장을 버리고 1명(나 포함)의 체력 1을 회복시켜요.';
  sharesRum(): boolean {
    return true;
  }
  canUseAbility(game: Game, me: SeatId, a: AbilityParams): string | null {
    if (game.abilityUsedThisTurn) return ONCE;
    if (a.cardIds.length !== 2 || a.cardIds[0] === a.cardIds[1] || !game.cardsInHand(me, a.cardIds)) return '버릴 손패 2장을 골라 주세요';
    const t = a.target === undefined ? undefined : game.seats[a.target];
    if (!t || !t.alive) return '회복시킬 사람을 골라 주세요';
    if (t.hp >= t.maxHp) return '그 사람은 이미 체력이 가득해요';
    return null;
  }
  useAbility(game: Game, me: SeatId, a: AbilityParams): void {
    game.abilityUsedThisTurn = true;
    const cards = a.cardIds.map((id) => game.removeFromHand(me, id)!);
    for (const c of cards) game.discardCard(c);
    game.emit({ type: 'discardCards', seat: me, cards: cards.map((c) => c.toView()) });
    game.emit({ type: 'ability', seat: me, character: 'dorothy' });
    game.heal(a.target!, 1);
  }
}

class Polly extends Character {
  readonly id = 'polly';
  readonly name = '수다쟁이 폴리';
  readonly maxHp = 3;
  readonly text = '내 턴에 1번, 손패 2장을 버리고 선장이 아닌 1명의 역할을 나만 몰래 봐요.';
  canUseAbility(game: Game, me: SeatId, a: AbilityParams): string | null {
    if (game.abilityUsedThisTurn) return ONCE;
    if (a.cardIds.length !== 2 || a.cardIds[0] === a.cardIds[1] || !game.cardsInHand(me, a.cardIds)) return '버릴 손패 2장을 골라 주세요';
    const t = a.target === undefined ? undefined : game.seats[a.target];
    if (!t || !t.alive || a.target === me) return '역할을 볼 다른 사람을 골라 주세요';
    if (t.role === 'captain') return '선장의 역할은 이미 모두 알아요';
    return null;
  }
  useAbility(game: Game, me: SeatId, a: AbilityParams): void {
    game.abilityUsedThisTurn = true;
    const cards = a.cardIds.map((id) => game.removeFromHand(me, id)!);
    for (const c of cards) game.discardCard(c);
    game.emit({ type: 'discardCards', seat: me, cards: cards.map((c) => c.toView()) });
    game.emit({ type: 'ability', seat: me, character: 'polly' });
    game.revealRoleTo(me, a.target!);
  }
}

class Ori extends Character {
  readonly id = 'ori';
  readonly name = '점쟁이 오르';
  readonly maxHp = 4;
  readonly text = '뽑기 단계에 덱 위 3장을 보고 2장을 가져와요. 남은 1장은 덱 맨 위에 둬요.';
  scoutsDraw(): boolean {
    return true;
  }
}

class Felix extends Character {
  readonly id = 'felix';
  readonly name = '냄비투구 펠릭스';
  readonly maxHp = 4;
  readonly text = '포격과 불붙은 배를 자동으로 피해요.';
  autoDodges(source: AttackSource): boolean {
    return source === 'cannonade' || source === 'fireShip';
  }
}

class Tara extends Character {
  readonly id = 'tara';
  readonly name = '돛잡이 타라';
  readonly maxHp = 4;
  readonly text = '칼질을 한 번도 쓰지 않은 턴이면, 턴을 마칠 때 카드 1장을 받아요.';
  drawsOnQuietTurn(): boolean {
    return true;
  }
}

class Luca extends Character {
  readonly id = 'luca';
  readonly name = '노름꾼 루카';
  readonly maxHp = 4;
  readonly text = '내 판정에서 ♣이 나오면 카드 1장을 받아요.';
  drawsOnClubJudge(): boolean {
    return true;
  }
}

class Gordon extends Character {
  readonly id = 'gordon';
  readonly name = '밧줄꾼 고든';
  readonly maxHp = 4;
  readonly text = '소매치기·밧줄 자르기·주사위 내기의 대상이 되면 판정: ♥·♦이면 무효로 해요.';
  resistsTakes(): boolean {
    return true;
  }
}

class Kiki extends Character {
  readonly id = 'kiki';
  readonly name = '원숭이 조련사 키키';
  readonly maxHp = 3;
  readonly text = '내 턴에 1번, 거리와 상관없이 1명의 손패 1장을 무작위로 훔치고, 대신 내 손패 1장을 줘요.';
  canUseAbility(game: Game, me: SeatId, a: AbilityParams): string | null {
    if (game.abilityUsedThisTurn) return ONCE;
    const cards = game.cardsInHand(me, a.cardIds);
    if (!cards || cards.length !== 1) return '줄 내 손패 1장을 골라 주세요';
    const t = a.target === undefined ? undefined : game.seats[a.target];
    if (!t || !t.alive || a.target === me) return '훔쳐 올 다른 사람을 골라 주세요';
    if (t.hand.length === 0) return '그 사람은 손패가 없어요';
    return null;
  }
  useAbility(game: Game, me: SeatId, a: AbilityParams): void {
    game.abilityUsedThisTurn = true;
    const target = a.target!;
    const mine = game.removeFromHand(me, a.cardIds[0])!;
    const hand = game.seats[target].hand;
    const stolen = hand.splice(game.rng.int(hand.length), 1)[0];
    game.seats[me].hand.push(stolen);
    game.seats[target].hand.push(mine);
    const involved = [me, target];
    const others = game.seats.map((s) => s.seat).filter((s) => !involved.includes(s));
    game.emit({ type: 'ability', seat: me, character: 'kiki' });
    game.emit({ type: 'steal', from: target, to: me, card: null, visibleTo: others });
    game.emit({ type: 'steal', from: target, to: me, card: stolen.toView(), visibleTo: involved });
    game.emit({ type: 'steal', from: me, to: target, card: null, visibleTo: others });
    game.emit({ type: 'steal', from: me, to: target, card: mine.toView(), visibleTo: involved });
  }
}

class Morgan extends Character {
  readonly id = 'morgan';
  readonly name = '상어 사냥꾼 모건';
  readonly maxHp = 4;
  readonly text = '체력이 2 이하이면 칼질을 한 턴에 2번까지 써요.';
  minSlashes(game: Game, me: SeatId): number {
    return game.seats[me].hp <= 2 ? 2 : 0;
  }
}

class Bartol extends Character {
  readonly id = 'bartol';
  readonly name = '덩치 바르톨';
  readonly maxHp = 5;
  readonly text = '덩치가 커서 남이 나를 볼 때 거리 -1.';
  distanceBonusAgainstMe(): number {
    return -1;
  }
}

class Pip extends Character {
  readonly id = 'pip';
  readonly name = '견습생 핍';
  readonly maxHp = 2;
  readonly text = '칼질·포격을 받을 때 판정: ♥이면 피해요. 칼질·포격·난투·결투·소매치기·밧줄 자르기·주사위 내기·불붙은 배의 대상이 되면 카드 1장을 받아요. 손패 한도가 체력 +2예요.';
  hasInnateBarrel(): boolean {
    return true;
  }
  drawWhenTargeted(): number {
    return 1;
  }
  handLimitBonus(): number {
    return 2;
  }
}

class Rumbo extends Character {
  readonly id = 'rumbo';
  readonly name = '술고래 럼보';
  readonly maxHp = 2;
  readonly text = '럼주로 체력 2를 회복하고, 체력 5까지 넘쳐서 마실 수 있어요. 시작 손패와 손패 한도가 체력 +3이에요.';
  rumHeal(): number {
    return 2;
  }
  rumCap(): number {
    return 5;
  }
  openingHandBonus(): number {
    return 3;
  }
  handLimitBonus(): number {
    return 3;
  }
}

class Jack extends Character {
  readonly id = 'jack';
  readonly name = '쌍칼 잭';
  readonly maxHp = 4;
  readonly text = '칼질을 한 턴에 몇 번이든 써요.';
  minSlashes(): number {
    return Infinity;
  }
}

export const CHARACTERS: Record<CharacterId, Character> = {
  tom: new Tom(),
  margo: new Margo(),
  lou: new Lou(),
  derrick: new Derrick(),
  orso: new Orso(),
  nico: new Nico(),
  hanna: new Hanna(),
  sila: new Sila(),
  bibi: new Bibi(),
  bruno: new Bruno(),
  dorothy: new Dorothy(),
  ori: new Ori(),
  felix: new Felix(),
  tara: new Tara(),
  luca: new Luca(),
  gordon: new Gordon(),
  kiki: new Kiki(),
  morgan: new Morgan(),
  bartol: new Bartol(),
  pip: new Pip(),
  jack: new Jack(),
  rumbo: new Rumbo(),
  polly: new Polly(),
};

export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];

export interface CharacterInfo {
  name: string;
  maxHp: number;
  text: string;
}

export const CHARACTER_INFO = Object.fromEntries(
  CHARACTER_IDS.map((id) => [id, { name: CHARACTERS[id].name, maxHp: CHARACTERS[id].maxHp, text: CHARACTERS[id].text }]),
) as Record<CharacterId, CharacterInfo>;
