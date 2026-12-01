import { CHARACTER_INFO } from '../../src/engine/characters/roster';
import type { CharacterId } from '../../src/engine/types';
import { distance, handLimit, slashLimit } from '../../src/engine/rules';
import { buildView } from '../../src/host/view';
import { defaultActionFor } from '../../src/engine/defaults';
import { giveEquip, ids, makeGame, setHand, stackTop } from './helpers';

const noAi = () => false;
/** 5명: 0 선장, 1 반란, 2 반란, 3 첩자, 4 충성. chars는 0번부터 */
function game(chars: CharacterId[]) {
  const all: CharacterId[] = [...chars, ...(['derrick', 'bruno', 'hanna', 'orso', 'tom'] as CharacterId[]).filter((c) => !chars.includes(c))].slice(0, 5);
  const g = makeGame(5, { characters: all, expansionCards: true });
  g.start();
  return g;
}

describe('dorothy', () => {
  it('drinking a rum may also heal one hurt other by 1', () => {
    const g = game(['dorothy']);
    const [rum] = setHand(g, 0, ['rum']);
    g.seats[0].hp = 2;
    g.seats[2].hp = 1;
    g.apply(0, { type: 'playCard', cardId: rum.id });
    expect(g.seats[0].hp).toBe(3);
    expect(g.pending()).toEqual({ kind: 'rumShare', seat: 0, options: [2] });
    expect(g.apply(0, { type: 'chooseSeat', target: 1 }).ok).toBe(false);
    expect(g.apply(0, { type: 'chooseSeat', target: 2 }).ok).toBe(true);
    expect(g.seats[2].hp).toBe(2);
    expect(g.pending()).toEqual({ kind: 'turn', seat: 0 });
  });

  it('may drink alone, and may drink at full hp to heal someone else', () => {
    const g = game(['dorothy']);
    const [r1, r2] = setHand(g, 0, ['rum', 'rum']);
    expect(g.apply(0, { type: 'playCard', cardId: r1.id }).ok).toBe(false); // nobody hurt, me full
    g.seats[3].hp = 1;
    expect(g.apply(0, { type: 'playCard', cardId: r1.id }).ok).toBe(true);
    g.apply(0, { type: 'respond', cardIds: [] });
    expect(g.seats[3].hp).toBe(1);
    g.apply(0, { type: 'playCard', cardId: r2.id });
    g.apply(0, { type: 'chooseSeat', target: 3 });
    expect(g.seats[3].hp).toBe(2);
  });

  it('discards 2 cards once a turn to heal anyone hurt by 1, herself included', () => {
    const g = game(['dorothy']);
    const [a, b, c, d] = setHand(g, 0, ['slash', 'feast', 'slash', 'dodge']);
    g.seats[0].hp = 2;
    g.seats[1].hp = 1;
    expect(g.apply(0, { type: 'useAbility', cardIds: [a.id], target: 0 }).ok).toBe(false);
    expect(g.apply(0, { type: 'useAbility', cardIds: [a.id, b.id], target: 2 }).ok).toBe(false); // full hp
    expect(g.apply(0, { type: 'useAbility', cardIds: [a.id, b.id], target: 0 }).ok).toBe(true);
    expect(g.seats[0].hp).toBe(3);
    expect(ids(g.discard)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(g.apply(0, { type: 'useAbility', cardIds: [c.id, d.id], target: 1 }).ok).toBe(false);
  });
});

describe('ori', () => {
  it('has 4 hp', () => {
    expect(CHARACTER_INFO.ori.maxHp).toBe(4);
  });

  it('sees 3 cards in the draw step, keeps 2 and leaves the third on top; others cannot see them', () => {
    const g = makeGame(5, { characters: ['ori', 'bruno', 'hanna', 'orso', 'tom'] });
    g.start();
    const p = g.pending();
    if (p?.kind !== 'scout') throw new Error('expected scout');
    expect(p.cards).toHaveLength(3);
    expect(p.keep).toBe(2);
    expect(buildView(g, 1, noAi).pending).toMatchObject({ kind: 'scout', cards: [] });
    const [a, b, c] = p.cards;
    expect(g.apply(0, { type: 'respond', cardIds: [a.id] }).ok).toBe(false);
    expect(g.apply(0, { type: 'respond', cardIds: [a.id, 'nope'] }).ok).toBe(false);
    expect(g.apply(0, { type: 'respond', cardIds: [a.id, c.id] }).ok).toBe(true);
    expect(ids(g.seats[0].hand)).toEqual(expect.arrayContaining([a.id, c.id]));
    expect(ids(g.seats[0].hand)).not.toContain(b.id);
    expect(g.deck.at(-1)!.id).toBe(b.id);
    expect(g.pending()).toEqual({ kind: 'turn', seat: 0 });
  });

  it('the default keeps the first cards', () => {
    const g = makeGame(5, { characters: ['ori', 'bruno', 'hanna', 'orso', 'tom'] });
    g.start();
    const p = g.pending();
    if (p?.kind !== 'scout') throw new Error('expected scout');
    expect(defaultActionFor(g, p)).toEqual({ type: 'respond', cardIds: [p.cards[0].id, p.cards[1].id] });
  });
});

describe('felix', () => {
  it('ignores cannonades without being asked', () => {
    const g = game(['derrick', 'felix']);
    const [cannon] = setHand(g, 0, ['cannonade']);
    g.apply(0, { type: 'playCard', cardId: cannon.id });
    while (g.pending()?.kind === 'respondAttack') {
      expect(g.pending()?.seat).not.toBe(1);
      g.apply(g.pending()!.seat, { type: 'respond', cardIds: [] });
    }
    expect(g.seats[1].hp).toBe(g.seats[1].maxHp);
  });
});

describe('tara', () => {
  it('draws one card at the end of a turn without slashes', () => {
    const g = game(['tara']);
    setHand(g, 0, []);
    g.apply(0, { type: 'endTurn' });
    expect(g.seats[0].hand).toHaveLength(1);
    expect(g.current).toBe(1);
  });

  it('draws nothing after slashing', () => {
    const g = game(['tara']);
    const [slash] = setHand(g, 0, ['slash']);
    g.apply(0, { type: 'playCard', cardId: slash.id, target: 1 });
    g.apply(1, { type: 'respond', cardIds: [] });
    g.apply(0, { type: 'endTurn' });
    expect(g.seats[0].hand).toHaveLength(0);
  });
});

describe('luca', () => {
  it('draws a card when his judgment shows clubs', () => {
    const g = game(['derrick', 'luca']);
    giveEquip(g, 1, 'barrel');
    setHand(g, 1, []);
    const [slash] = setHand(g, 0, ['slash']);
    stackTop(g, [{ suit: 'clubs' }]);
    g.apply(0, { type: 'playCard', cardId: slash.id, target: 1 });
    expect(g.seats[1].hand).toHaveLength(1);
  });
});

describe('gordon', () => {
  it('a red judgment cancels a pickpocket', () => {
    const g = game(['derrick', 'gordon']);
    const [rum] = setHand(g, 1, ['rum']);
    const [pp] = setHand(g, 0, ['pickpocket']);
    stackTop(g, [{ suit: 'diamonds' }]);
    g.apply(0, { type: 'playCard', cardId: pp.id, target: 1 });
    expect(ids(g.seats[1].hand)).toEqual([rum.id]);
    expect(g.events.find((e) => e.type === 'judge')).toMatchObject({ seat: 1, reason: 'pickpocket', success: true });
  });

  it('a black judgment lets it through', () => {
    const g = game(['derrick', 'gordon']);
    setHand(g, 1, ['rum']);
    const [cut] = setHand(g, 0, ['cutRope']);
    stackTop(g, [{ suit: 'spades', rank: 11 }]);
    g.apply(0, { type: 'playCard', cardId: cut.id, target: 1 });
    expect(g.seats[1].hand).toHaveLength(0);
  });
});

describe('kiki', () => {
  it('gives one of her cards and steals a random card from anyone, once per turn', () => {
    const g = game(['kiki']);
    const [mine, other] = setHand(g, 0, ['feast', 'brawl']);
    const [theirs] = setHand(g, 3, ['rum']);
    expect(g.apply(0, { type: 'useAbility', cardIds: [mine.id], target: 3 }).ok).toBe(true);
    expect(ids(g.seats[3].hand)).toEqual([mine.id]);
    expect(ids(g.seats[0].hand)).toEqual(expect.arrayContaining([other.id, theirs.id]));
    const outsider = g.events.filter((e) => e.type === 'steal' && e.visibleTo?.includes(2));
    expect(outsider.every((e) => e.type === 'steal' && e.card === null)).toBe(true);
    expect(g.apply(0, { type: 'useAbility', cardIds: [other.id], target: 2 }).ok).toBe(false);
  });

  it('needs a target with cards, not herself', () => {
    const g = game(['kiki']);
    const [mine] = setHand(g, 0, ['feast']);
    setHand(g, 2, []);
    expect(g.apply(0, { type: 'useAbility', cardIds: [mine.id], target: 2 }).ok).toBe(false);
    expect(g.apply(0, { type: 'useAbility', cardIds: [mine.id], target: 0 }).ok).toBe(false);
  });
});

describe('morgan', () => {
  it('may slash twice a turn at 2 hp or less', () => {
    const g = game(['morgan']);
    g.seats[0].hp = 3;
    expect(slashLimit(g, 0)).toBe(1);
    g.seats[0].hp = 2;
    expect(slashLimit(g, 0)).toBe(2);
  });
});

describe('bartol', () => {
  it('has 5 hp and is one step closer for everyone', () => {
    const g = game(['tom', 'derrick', 'bartol']);
    expect(g.seats[2].maxHp).toBe(5);
    expect(distance(g, 0, 2)).toBe(1); // 원래 거리 2
    expect(distance(g, 2, 0)).toBe(2);
  });
});

describe('pip', () => {
  function slashPip(g: ReturnType<typeof game>) {
    const [slash] = setHand(g, 0, ['slash']);
    g.apply(0, { type: 'playCard', cardId: slash.id, target: 1 });
  }

  it('has 2 hp and dodges a slash on a ♥ judgement, like a barrel', () => {
    const g = game(['tom', 'pip']);
    expect(g.seats[1].maxHp).toBe(2);
    stackTop(g, [{ kind: 'slash' }, { kind: 'rum', suit: 'hearts' }]);
    slashPip(g);
    expect(g.events.find((e) => e.type === 'judge')).toMatchObject({ seat: 1, success: true, reason: 'barrel' });
    expect(g.pending()?.kind).not.toBe('respondAttack');
    expect(g.seats[1].hp).toBe(2);
  });

  it('flips only 1 card for the own judgement', () => {
    const g = game(['tom', 'pip']);
    const [, spade, heart] = stackTop(g, [{ kind: 'slash' }, { kind: 'slash', suit: 'spades' }, { kind: 'rum', suit: 'hearts' }]);
    slashPip(g);
    expect(g.events.find((e) => e.type === 'judge')).toMatchObject({ seat: 1, success: false, card: { id: spade.id } });
    expect(ids(g.discard)).not.toContain(heart.id);
    expect(g.pending()).toMatchObject({ kind: 'respondAttack', seat: 1 });
  });

  it('draws 1 card when slashed, before answering, and can dodge with it', () => {
    const g = game(['tom', 'pip']);
    setHand(g, 1, []);
    stackTop(g, [{ kind: 'dodge', suit: 'spades' }, { kind: 'slash', suit: 'spades' }]);
    slashPip(g);
    expect(g.pending()).toMatchObject({ kind: 'respondAttack', seat: 1 });
    expect(g.seats[1].hand.map((c) => c.kind)).toEqual(['dodge']);
    g.apply(1, { type: 'respond', cardIds: [g.seats[1].hand[0].id] });
    expect(g.seats[1].hp).toBe(2);
  });

  it('does not draw when hurt', () => {
    const g = game(['tom', 'pip']);
    setHand(g, 1, []);
    g.dealDamage(1, 1, null);
    expect(g.seats[1].hand.length).toBe(0);
  });

  it('draws 1 when caught in a cannonade or a brawl, and when targeted by a pickpocket', () => {
    for (const kind of ['cannonade', 'brawl'] as const) {
      const g = game(['tom', 'pip']);
      setHand(g, 1, []);
      const [c] = setHand(g, 0, [kind]);
      g.apply(0, { type: 'playCard', cardId: c.id });
      expect(g.events.some((e) => e.type === 'ability' && e.seat === 1)).toBe(true);
    }
    const g = game(['tom', 'pip']);
    setHand(g, 1, ['rum']);
    const [pp] = setHand(g, 0, ['pickpocket']);
    expect(g.apply(0, { type: 'playCard', cardId: pp.id, target: 1 }).ok).toBe(true);
    // 1장 + 받은 1장 − 뺏긴 1장
    expect(g.seats[1].hand.length).toBe(1);
  });

  it('does not draw from a brig', () => {
    const g = game(['tom', 'pip']);
    setHand(g, 1, []);
    const [b] = setHand(g, 0, ['brig']);
    g.apply(0, { type: 'playCard', cardId: b.id, target: 1 });
    expect(g.seats[1].hand.length).toBe(0);
  });

  it('may hold hp + 2 cards', () => {
    const g = game(['tom', 'pip']);
    expect(handLimit(g, 1)).toBe(g.seats[1].hp + 2);
  });

  it('a real barrel gives a second chance after a failed own judgement', () => {
    const g = game(['tom', 'pip']);
    giveEquip(g, 1, 'barrel');
    stackTop(g, [{ kind: 'slash' }, { kind: 'slash', suit: 'spades' }, { kind: 'rum', suit: 'hearts' }]);
    slashPip(g);
    const judges = g.events.filter((e) => e.type === 'judge');
    expect(judges.map((e) => (e as { success: boolean }).success)).toEqual([false, true]);
    expect(g.seats[1].hp).toBe(2);
  });
});

describe('jack', () => {
  it('may slash any number of times a turn', () => {
    const g = game(['jack']);
    const [a, b, c] = setHand(g, 0, ['slash', 'slash', 'slash']);
    for (const s of [a, b, c]) {
      expect(g.apply(0, { type: 'playCard', cardId: s.id, target: 1 }).ok).toBe(true);
      while (g.pending()?.seat !== 0) g.apply(g.pending()!.seat, { type: 'respond', cardIds: [] });
    }
    expect(slashLimit(g, 0)).toBe(Infinity);
  });
});

describe('rumbo', () => {
  it('has 2 hp and starts with 3 extra cards', () => {
    const g = game(['tom', 'rumbo']);
    expect(g.seats[1].maxHp).toBe(2);
    expect(g.seats[1].hand.length).toBe(5);
  });

  it('a rum heals 2 and may go past max hp up to 5', () => {
    const g = game(['rumbo']);
    const [a, b, c] = setHand(g, 0, ['rum', 'rum', 'rum']);
    g.seats[0].hp = 2; // 선장이라 최대 체력 3
    expect(g.apply(0, { type: 'playCard', cardId: a.id }).ok).toBe(true);
    expect(g.seats[0].hp).toBe(4);
    expect(g.apply(0, { type: 'playCard', cardId: b.id }).ok).toBe(true);
    expect(g.seats[0].hp).toBe(5);
    expect(g.apply(0, { type: 'playCard', cardId: c.id }).ok).toBe(false);
  });

  it('other heals stop at max hp and never lower an over-max hp', () => {
    const g = game(['rumbo']);
    g.seats[0].hp = 5;
    g.heal(0, 1);
    expect(g.seats[0].hp).toBe(5);
    g.seats[0].hp = 1;
    g.heal(0, 5);
    expect(g.seats[0].hp).toBe(g.seats[0].maxHp);
  });

  it('may hold hp + 3 cards', () => {
    const g = game(['rumbo']);
    expect(handLimit(g, 0)).toBe(g.seats[0].hp + 3);
  });
});

describe('polly', () => {
  it('discards 2 cards once a turn to secretly see a non-captain role', () => {
    const g = game(['polly']);
    expect(g.seats[0].maxHp).toBe(4); // 체력 3 + 선장 1
    const [a, b, c, d] = setHand(g, 0, ['slash', 'dodge', 'rum', 'slash']);
    expect(g.apply(0, { type: 'useAbility', cardIds: [a.id, b.id], target: 1 }).ok).toBe(true);
    expect(ids(g.discard)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(g.events.find((e) => e.type === 'roleRevealed')).toMatchObject({ seat: 0, target: 1, role: 'rebel', visibleTo: [0] });
    expect(buildView(g, 0, noAi).seats[1].role).toBe('rebel');
    expect(buildView(g, 2, noAi).seats[1].role).toBeNull();
    expect(g.apply(0, { type: 'useAbility', cardIds: [c.id, d.id], target: 2 }).ok).toBe(false);
  });

  it('needs exactly 2 different own cards and a living other', () => {
    const g = game(['polly']);
    const [p, q] = setHand(g, 0, ['slash', 'dodge']);
    expect(g.apply(0, { type: 'useAbility', cardIds: [p.id], target: 1 }).ok).toBe(false);
    expect(g.apply(0, { type: 'useAbility', cardIds: [p.id, p.id], target: 1 }).ok).toBe(false);
    expect(g.apply(0, { type: 'useAbility', cardIds: [p.id, q.id], target: 0 }).ok).toBe(false);
    g.seats[2].alive = false;
    expect(g.apply(0, { type: 'useAbility', cardIds: [p.id, q.id], target: 2 }).ok).toBe(false);
  });

  it('cannot peek at the captain', () => {
    const g = makeGame(5, { characters: ['tom', 'polly', 'bruno', 'hanna', 'orso'], expansionCards: true });
    g.start();
    // 선장 턴을 넘겨 폴리(1번) 차례로
    setHand(g, 0, []);
    g.apply(0, { type: 'endTurn' });
    while (g.pending()?.seat !== 1 || g.pending()?.kind !== 'turn') g.apply(g.pending()!.seat, defaultActionFor(g, g.pending()!));
    const [a, b] = setHand(g, 1, ['slash', 'dodge']);
    expect(g.apply(1, { type: 'useAbility', cardIds: [a.id, b.id], target: 0 }).ok).toBe(false);
    expect(g.apply(1, { type: 'useAbility', cardIds: [a.id, b.id], target: 2 }).ok).toBe(true);
  });
});
