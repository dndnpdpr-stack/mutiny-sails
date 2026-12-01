import type { Rng } from '../engine/rng';
import type { Action, CardKind, CardView, JudgeReason, PendingView, PlayerView, PlayHint, SeatId } from '../engine/types';
import type { AiMemory, Difficulty } from './memory';
import { CHARACTER_INFO } from '../engine/characters/roster';
import { roleCount } from '../engine/Game';

const WEAPON_RANGE: Partial<Record<CardKind, number>> = { pistol: 2, musket: 3, longMusket: 4, deckCannon: 5, twinPistols: 1, harpoon: 2 };
const WEAPONS = Object.keys(WEAPON_RANGE) as CardKind[];

/** 낮을수록 먼저 버린다 */
const KEEP_VALUE: Record<CardKind, number> = {
  rum: 9, dodge: 8, slash: 7, duel: 6, brig: 6, pickpocket: 6, cutRope: 5, cannonade: 5, brawl: 4,
  supplyShip: 5, merchantRaid: 5, feast: 3, loot: 5, pistol: 3, musket: 3, longMusket: 3, deckCannon: 3,
  twinPistols: 2, spyglass: 4, dinghy: 4, barrel: 5, powderKeg: 0,
  parrotTattle: 4, treasureMap: 5, diceWager: 4, fireShip: 5, walkPlank: 3,
  leatherCoat: 6, harpoon: 3, compass: 4, luckyCoin: 5, blackFlag: 3,
};

const isTurnOf = (view: PlayerView): boolean => view.pending?.seat === view.you;

/**
 * 어려움의 반란 선원은 정체를 숨기다가(선장을 안 친다) 기회가 오면 몰아친다.
 * 기회: 선장이 약해졌거나, 이미 들켰거나, 3라운드가 지났거나, 남은 사람이 적거나, 칼질 2장 이상으로 선장을 칠 수 있을 때
 */
export function rebelHiding(view: PlayerView, mem: AiMemory): boolean {
  if (mem.level !== 'hard' || view.myRole !== 'rebel') return false;
  const captain = view.seats.find((s) => s.role === 'captain' && s.alive);
  if (!captain) return false;
  const alive = view.seats.filter((s) => s.alive).length;
  const slashes = view.myHand.filter((c) => c.kind === 'slash').length;
  const canHitCaptain = view.hints.some((h) => h.targets?.includes(captain.seat) && view.myHand.find((c) => c.id === h.cardId)?.kind === 'slash');
  const strike = captain.hp <= 2 || mem.foe(view.you) >= 2 || mem.rounds >= 3 || alive <= 3 || (canHitCaptain && slashes >= 2);
  return !strike;
}

/** 난이도별 "이 점수 이상이어야 공격한다". 쉬움은 원래 기준, 보통·어려움은 근거(점수 1 이상)가 있어야 */
function minScore(mem: AiMemory, easy: number): number {
  return mem.level === 'easy' ? easy : Math.max(easy, 1);
}

function targetScore(view: PlayerView, mem: AiMemory, t: SeatId): number {
  const seat = view.seats[t];
  if (view.myRole === 'hunter') {
    const b = view.myBounty;
    if (b && b.state === 'open' && b.target === t) return 20 + (5 - seat.hp) * 0.6;
    // 표적이 아니면 건드리지 않는다. 나를 노린 사람에게만 조금
    return mem.attackedMe(t) ? 1 : -5;
  }
  const alive = view.seats.filter((s) => s.alive).length;
  const level: Difficulty = mem.level;
  // 약한 상대 몰아치기: 어려움은 더 강하게
  const weak = (5 - seat.hp) * (level === 'hard' ? 0.6 : 0.3);
  const foe = mem.foe(t);
  const isCaptain = seat.role === 'captain';
  // 고자질 등으로 역할을 알게 된 상대
  const known = seat.alive ? seat.role : null;
  const captainSide = known === 'loyalist';
  const enemyOfCaptain = known === 'rebel' || known === 'spy';
  if (level !== 'easy') {
    // 근거 있는 상대만: 단서가 없는(foe 0) 사람은 약해도 0점
    const lean = (sign: number) => (sign * foe > 0 ? sign * foe * 2 + weak : sign * foe * 2);
    // 4라운드가 지나도록 단서가 없으면 선장 쪽은 아직 정체를 안 드러낸 사람을 의심하기 시작한다 (교착 방지)
    const suspectQuiet = mem.rounds >= 4 && foe === 0 ? 1 + weak : 0;
    // 반란 선원이 다 쓰러졌는데 게임이 안 끝났으면 첩자가 남아 있다: 정체 모르는 사람 중 수상한 순서로 (교착 방지)
    const deadRebels = view.seats.filter((s) => !s.alive && s.role === 'rebel').length;
    // 충성 선원끼리 치지 않도록 선장만 한다
    const spyHunt =
      view.myRole === 'captain' && deadRebels >= roleCount(view.seats.length, 'rebel') && known === null && seat.alive ? Math.max(1.5, 3 + foe + weak) : 0;
    switch (view.myRole) {
      case 'captain':
      case 'loyalist':
        if (captainSide || (isCaptain && view.myRole === 'loyalist')) return -100;
        // 정체를 확실히 아는 적은 행동 점수와 상관없이 친다 (연기에 속지 않는다)
        if (enemyOfCaptain) return 10 + weak;
        if (spyHunt) return spyHunt;
        return lean(1) + suspectQuiet;
      case 'rebel':
        if (known === 'rebel') return -100;
        if (isCaptain) return rebelHiding(view, mem) ? -10 : 20 + weak;
        if (captainSide) return 10 + weak;
        return lean(-1);
      case 'spy': {
        // 반란 선원이 살아 있을 때 선장이 쓰러지면 첩자도 진다. 쓰러진 사람의 역할은 공개되니 인원표로 남은 수를 센다
        const n = view.seats.length;
        const dead = (r: string) => view.seats.filter((s) => !s.alive && s.role === r).length;
        const rebelsLeft = roleCount(n, 'rebel') - dead('rebel');
        if (alive <= 2 || rebelsLeft <= 0) return isCaptain ? 20 + weak : captainSide ? 8 + weak : 1;
        if (isCaptain) return -10;
        if (known === 'rebel') return 10 + weak;
        // 선장 편(충성·사냥꾼)이 모두 쓰러졌으면, 정체를 모르는 나머지는 모두 반란 선원이다
        const sideLeft = roleCount(n, 'loyalist') - dead('loyalist') + roleCount(n, 'hunter') - dead('hunter');
        if (sideLeft <= 0 && known === null && seat.alive) return 10 + weak;
        return lean(1);
      }
      default:
        return 0;
    }
  }
  switch (view.myRole) {
    case 'captain':
      if (captainSide) return -100;
      return foe * 2 + 1 + weak + (enemyOfCaptain ? 5 : 0);
    case 'loyalist':
      if (isCaptain || captainSide) return -100;
      return foe * 2 + weak + (enemyOfCaptain ? 5 : 0);
    case 'rebel':
      if (known === 'rebel') return -100;
      return isCaptain ? 20 : -foe * 2 + weak + (captainSide ? 3 : 0);
    case 'spy':
      if (alive <= 2) return isCaptain ? 20 : 0;
      return (isCaptain ? -5 : 5) + (foe > 0 ? 1 : 0) + weak;
    default:
      return weak; // 역할을 아직 모를 때(게임 중에는 오지 않음)
  }
}

function bestTarget(view: PlayerView, mem: AiMemory, candidates: SeatId[], minScore: number): SeatId | null {
  let best: SeatId | null = null;
  let bestScore = -Infinity;
  for (const t of candidates) {
    const s = targetScore(view, mem, t);
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  return best !== null && bestScore >= minScore ? best : null;
}

function byKind(hand: CardView[], kind: CardKind): CardView[] {
  return hand.filter((c) => c.kind === kind);
}

function decideTurn(view: PlayerView, mem: AiMemory): Action {
  const me = view.seats[view.you];
  const hand = view.myHand;
  const kindOf = (h: PlayHint) => hand.find((c) => c.id === h.cardId)?.kind;
  const hintsOf = (...kinds: CardKind[]) => view.hints.filter((h) => kinds.includes(kindOf(h) as CardKind));
  const equipped = (k: CardKind) => me.equipment.some((c) => c.kind === k);
  const hasWeapon = me.equipment.some((c) => WEAPONS.includes(c.kind));
  const play = (h: PlayHint, target?: SeatId): Action =>
    target === undefined ? { type: 'playCard', cardId: h.cardId } : { type: 'playCard', cardId: h.cardId, target };

  // 장비
  for (const h of hintsOf('pistol', 'musket', 'longMusket', 'deckCannon', 'harpoon')) {
    if (WEAPON_RANGE[kindOf(h)!]! > view.myRange) return play(h);
  }
  if (!hasWeapon && byKind(hand, 'slash').length >= 2) {
    const twin = hintsOf('twinPistols')[0];
    if (twin) return play(twin);
  }
  for (const k of ['spyglass', 'dinghy', 'barrel', 'leatherCoat', 'compass', 'luckyCoin', 'blackFlag'] as const) {
    if (!equipped(k)) {
      const h = hintsOf(k)[0];
      if (h) return play(h);
    }
  }

  // 회복. 어려움은 럼주를 쓰러질 때를 대비해 아껴 두고, 체력이 2 이하거나 손패가 넘칠 때만 마신다
  const saveRum = mem.level === 'hard' && me.hp > 2 && hand.length <= me.hp;
  // 럼보는 최대 체력을 넘어서도 마신다 (마실 수 있으면 힌트가 있다)
  // 도로시는 체력이 가득해도 다친 우리 편을 같이 살리려고 마신다
  const dorothyShare = me.character === 'dorothy' && othersAlive(view).some((t) => view.seats[t].hp < view.seats[t].maxHp && targetScore(view, mem, t) < 0);
  if ((me.hp < me.maxHp || me.character === 'rumbo' || dorothyShare) && !saveRum) {
    const h = hintsOf('rum')[0];
    if (h) return play(h);
  }

  // 캐릭터 능력
  const ability = abilityAction(view, mem);
  if (ability) return ability;

  // 카드 뽑기
  for (const k of ['supplyShip', 'merchantRaid', 'loot', 'treasureMap'] as const) {
    const h = hintsOf(k)[0];
    if (h) return play(h);
  }
  if (me.hp < me.maxHp) {
    const h = hintsOf('feast')[0];
    if (h) return play(h);
  }

  // 정보: 역할을 모르는 사람의 역할 알아내기
  for (const h of hintsOf('parrotTattle')) {
    const unknown = (h.targets ?? []).filter((t) => view.seats[t].role === null);
    if (unknown.length) return play(h, [...unknown].sort((a, b) => Math.abs(mem.foe(b)) - Math.abs(mem.foe(a)))[0]);
  }

  // 공격
  for (const h of hintsOf('slash')) {
    const t = bestTarget(view, mem, h.targets ?? [], minScore(mem, 0));
    if (t !== null) return play(h, t);
  }
  // 모두를 치는 카드: 지켜야 할 사람(선장 등)이 체력 1이면 쓰러뜨릴 수 있으니 쓰지 않는다
  const wouldFinishFriend = othersAlive(view).some((t) => view.seats[t].hp <= 1 && targetScore(view, mem, t) <= -10);
  if (me.hp >= 3 && !wouldFinishFriend) {
    const h = hintsOf('cannonade', 'brawl')[0];
    if (h) return play(h);
  }
  for (const h of hintsOf('duel')) {
    if (byKind(hand, 'slash').length < 2) break;
    const t = bestTarget(view, mem, h.targets ?? [], 1);
    if (t !== null) return play(h, t);
  }
  for (const h of hintsOf('pickpocket', 'cutRope')) {
    const candidates = (h.targets ?? []).filter((t) => view.seats[t].handCount + view.seats[t].equipment.length > 0);
    const t = bestTarget(view, mem, candidates, minScore(mem, 0));
    if (t === null) continue;
    const seat = view.seats[t];
    if (seat.handCount === 0) return { type: 'playCard', cardId: h.cardId, target: t, targetCardId: seat.equipment[0].id };
    return play(h, t);
  }
  if (me.hp >= 2) {
    for (const h of hintsOf('fireShip')) {
      // 대상 양옆도 맞으므로 맞는 사람 모두의 점수를 더하고, 우리 편이 끼면 쓰지 않는다
      let best: SeatId | null = null;
      let bestScore = 1;
      for (const t of h.targets ?? []) {
        const scores = fireVictims(view, t).map((v) => targetScore(view, mem, v));
        if (scores.some((s) => s <= -50)) continue;
        const sum = scores.reduce((a, b) => a + b, 0);
        if (sum >= bestScore) [best, bestScore] = [t, sum];
      }
      if (best !== null) return play(h, best);
    }
  }
  for (const h of hintsOf('diceWager')) {
    const t = bestTarget(view, mem, (h.targets ?? []).filter((s) => view.seats[s].handCount > 0), minScore(mem, 0));
    if (t !== null) return play(h, t);
  }
  for (const h of hintsOf('walkPlank')) {
    const most = Math.max(...othersAlive(view).map((s) => view.seats[s].handCount));
    if (hand.length - 1 < most) return play(h);
  }
  for (const h of hintsOf('brig')) {
    const t = bestTarget(view, mem, h.targets ?? [], 1);
    if (t !== null) return play(h, t);
  }
  const peek = pollyPeek(view, mem);
  if (peek) return peek;
  return { type: 'endTurn' };
}

/** 폴리: 턴을 마치기 전, 어차피 버릴 넘치는 카드 2장으로 가장 헷갈리는 사람의 역할을 본다 */
function pollyPeek(view: PlayerView, mem: AiMemory): Action | null {
  const me = view.seats[view.you];
  if (me.character !== 'polly' || view.abilityUsed) return null;
  const unknown = othersAlive(view).filter((t) => view.seats[t].role === null);
  const limit = me.hp;
  if (unknown.length === 0 || view.myHand.length - 2 < limit) return null;
  const junk = [...view.myHand].sort((a, b) => KEEP_VALUE[a.kind] - KEEP_VALUE[b.kind]).slice(0, 2);
  const t = [...unknown].sort((a, b) => Math.abs(mem.foe(a)) - Math.abs(mem.foe(b)))[0];
  return { type: 'useAbility', cardIds: junk.map((c) => c.id), target: t };
}

/** 엔진의 불붙은 배와 같은 규칙: 대상과 그 양옆(나 제외) */
function fireVictims(view: PlayerView, target: SeatId): SeatId[] {
  const alive = view.seats.filter((s) => s.alive).map((s) => s.seat);
  const i = alive.indexOf(target);
  const left = alive[(i - 1 + alive.length) % alive.length];
  const right = alive[(i + 1) % alive.length];
  return [...new Set([target, right, left])].filter((s) => s !== view.you);
}

const GEAR_TO_REMOVE: CardKind[] = ['barrel', 'leatherCoat', 'deckCannon', 'longMusket', 'musket', 'harpoon', 'pistol', 'twinPistols', 'dinghy', 'spyglass', 'luckyCoin', 'compass', 'blackFlag'];

/** 도로시·키키처럼 턴에 직접 쓰는 능력 */
function abilityAction(view: PlayerView, mem: AiMemory): Action | null {
  const me = view.seats[view.you];
  if (view.abilityUsed) return null;
  const others = othersAlive(view);
  if (me.character === 'dorothy') {
    // 값싼 카드 2장으로: 내가 체력 2 이하면 나, 아니면 다친 우리 편 중 가장 확실한 사람
    const junk = [...view.myHand].sort((a, b) => KEEP_VALUE[a.kind] - KEEP_VALUE[b.kind]).slice(0, 2);
    if (junk.length < 2 || junk.some((c) => KEEP_VALUE[c.kind] > 5)) return null;
    const heal = (t: SeatId): Action => ({ type: 'useAbility', cardIds: junk.map((c) => c.id), target: t });
    if (me.hp < me.maxHp && me.hp <= 2) return heal(view.you);
    const allies = others.filter((t) => view.seats[t].hp < view.seats[t].maxHp && targetScore(view, mem, t) < 0);
    if (allies.length === 0) return me.hp < me.maxHp ? heal(view.you) : null;
    return heal(allies.sort((a, b) => targetScore(view, mem, a) - targetScore(view, mem, b))[0]);
  }
  if (me.character === 'kiki') {
    const junk = [...view.myHand].sort((a, b) => KEEP_VALUE[a.kind] - KEEP_VALUE[b.kind])[0];
    if (!junk || KEEP_VALUE[junk.kind] > 4) return null;
    const withGear = others.filter((t) => view.seats[t].equipment.some((c) => GEAR_TO_REMOVE.includes(c.kind)));
    const t = bestTarget(view, mem, withGear, 1);
    if (t === null) return null;
    const gear = [...view.seats[t].equipment]
      .filter((c) => GEAR_TO_REMOVE.includes(c.kind))
      .sort((a, b) => GEAR_TO_REMOVE.indexOf(a.kind) - GEAR_TO_REMOVE.indexOf(b.kind))[0];
    return { type: 'useAbility', cardIds: [junk.id], target: t, targetCardId: gear.id };
  }
  return null;
}

function lowestValue(cards: CardView[], count: number): string[] {
  return [...cards].sort((a, b) => KEEP_VALUE[a.kind] - KEEP_VALUE[b.kind]).slice(0, count).map((c) => c.id);
}

function nextAliveAfter(view: PlayerView, from: SeatId): SeatId {
  const n = view.seats.length;
  for (let i = 1; i < n; i++) {
    const s = (from + i) % n;
    if (view.seats[s].alive) return s;
  }
  return from;
}

function othersAlive(view: PlayerView): SeatId[] {
  return view.seats.filter((s) => s.alive && s.seat !== view.you).map((s) => s.seat);
}

/** 판정 이유별로 나에게 좋은 결과인지 */
function goodJudge(c: CardView, reason: JudgeReason): boolean {
  switch (reason) {
    case 'powderKeg':
      return !(c.suit === 'spades' && c.rank >= 2 && c.rank <= 9);
    case 'seaMonster':
      return c.suit !== 'spades';
    case 'pickpocket':
    case 'cutRope':
    case 'diceWager':
      return c.suit === 'hearts' || c.suit === 'diamonds';
    default:
      return c.suit === 'hearts';
  }
}

function chooseJudgeCard(view: PlayerView, options: CardView[], reason: JudgeReason): CardView {
  const good = options.filter((c) => goodJudge(c, reason));
  const pool = good.length ? good : options;
  // 노름꾼 루카는 결과가 같으면 ♣을 골라 카드 1장을 더 받는다
  if (view.seats[view.you].character === 'luca') return pool.find((c) => c.suit === 'clubs') ?? pool[0];
  return pool[0];
}

/** 판단이 서지 않을 때의 기본 행동 (엔진의 시간 초과 규칙과 같다) */
export function fallbackAction(view: PlayerView): Action | null {
  const p = view.pending;
  if (!p || p.seat !== view.you) return null;
  switch (p.kind) {
    case 'turn':
      return { type: 'endTurn' };
    case 'respondAttack':
    case 'respondBrawl':
    case 'respondDuel':
    case 'dying':
      return { type: 'respond', cardIds: [] };
    case 'discardExcess':
      return { type: 'discard', cardIds: view.myHand.slice(0, p.count).map((c) => c.id) };
    case 'loot':
    case 'treasureMap':
      return { type: 'chooseCard', cardId: p.revealed[0].id };
    case 'judgeChoice':
      return { type: 'chooseCard', cardId: p.options[0].id };
    case 'peekTarget': {
      const others = othersAlive(view);
      return { type: 'chooseSeat', target: others.find((s) => view.seats[s].handCount > 0) ?? others[0] };
    }
    case 'passKeg':
      return { type: 'chooseSeat', target: nextAliveAfter(view, view.you) };
    case 'peekSwap':
    case 'rumShare':
      return { type: 'respond', cardIds: [] };
    case 'drawSource':
      return { type: 'chooseDrawSource', fromDiscard: false };
    case 'chooseCharacter':
      return { type: 'chooseCharacter', character: p.options[0] };
    case 'drawRole':
      return { type: 'drawRole', slot: p.slots[0] };
    case 'fortune':
      return { type: 'fortune', toBottom: false };
  }
}

function respond(view: PlayerView, p: PendingView): Action | null {
  const hand = view.myHand;
  switch (p.kind) {
    case 'respondAttack': {
      const d = byKind(hand, 'dodge')[0];
      return { type: 'respond', cardIds: d ? [d.id] : [] };
    }
    case 'respondBrawl': {
      const s = byKind(hand, 'slash')[0];
      return { type: 'respond', cardIds: s ? [s.id] : [] };
    }
    case 'respondDuel': {
      const s = byKind(hand, 'slash');
      return { type: 'respond', cardIds: s.length >= p.required ? s.slice(0, p.required).map((c) => c.id) : [] };
    }
    case 'dying': {
      const r = byKind(hand, 'rum');
      return { type: 'respond', cardIds: r.length >= p.need ? r.slice(0, p.need).map((c) => c.id) : [] };
    }
    default:
      return null;
  }
}

/** view만 보고 행동을 고른다. 내가 기다림의 대상이 아니면 null */
export function decide(view: PlayerView, mem: AiMemory, rng: Rng, level?: Difficulty): Action | null {
  if (level) mem.level = level;
  mem.update(view);
  const p = view.pending;
  if (!p || !isTurnOf(view)) return null;

  const responded = respond(view, p);
  if (responded) return responded;

  switch (p.kind) {
    case 'turn':
      return decideTurn(view, mem);
    case 'discardExcess':
      return { type: 'discard', cardIds: lowestValue(view.myHand, p.count) };
    case 'loot':
    case 'treasureMap': {
      const best = [...p.revealed].sort((a, b) => KEEP_VALUE[b.kind] - KEEP_VALUE[a.kind])[0];
      return { type: 'chooseCard', cardId: best.id };
    }
    case 'judgeChoice':
      return { type: 'chooseCard', cardId: chooseJudgeCard(view, p.options, p.reason).id };
    case 'rumShare': {
      // 다친 우리 편 중 가장 확실한 사람. 우리 편이 없으면 혼자 마신다
      const allies = p.options.filter((t) => targetScore(view, mem, t) < 0).sort((a, b) => targetScore(view, mem, a) - targetScore(view, mem, b));
      return allies.length ? { type: 'chooseSeat', target: allies[0] } : { type: 'respond', cardIds: [] };
    }
    case 'peekSwap': {
      // 엿본 카드가 내 가장 쓸모없는 카드보다 확실히 좋고, 상대가 우리 편이 아니면 바꾼다
      const worst = [...view.myHand].sort((a, b) => KEEP_VALUE[a.kind] - KEEP_VALUE[b.kind])[0];
      const ok = p.card && worst && KEEP_VALUE[p.card.kind] >= KEEP_VALUE[worst.kind] + 2 && targetScore(view, mem, p.target) > -10;
      return { type: 'respond', cardIds: ok ? [worst.id] : [] };
    }
    case 'peekTarget': {
      const others = othersAlive(view).filter((s) => view.seats[s].handCount > 0);
      const pool = others.length ? others : othersAlive(view);
      return { type: 'chooseSeat', target: bestTarget(view, mem, pool, -Infinity) ?? pool[rng.int(pool.length)] };
    }
    case 'drawSource': {
      const top = view.discardTop;
      return { type: 'chooseDrawSource', fromDiscard: !!top && (top.kind === 'rum' || top.kind === 'dodge' || top.kind === 'slash') };
    }
    case 'chooseCharacter': {
      const best = Math.max(...p.options.map((id) => CHARACTER_INFO[id].maxHp));
      const top = p.options.filter((id) => CHARACTER_INFO[id].maxHp === best);
      return { type: 'chooseCharacter', character: top[rng.int(top.length)] };
    }
    case 'drawRole':
      return { type: 'drawRole', slot: p.slots[rng.int(p.slots.length)] };
    case 'fortune':
      return { type: 'fortune', toBottom: !!p.card && KEEP_VALUE[p.card.kind] < 5 };
    default:
      return fallbackAction(view);
  }
}
