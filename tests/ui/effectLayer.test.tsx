import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EffectLayer } from '../../src/ui/anim/EffectLayer';
import type { Effect } from '../../src/ui/anim/effects';

const fly = (at: number, from: any = 'deck', to: any = 'hand'): Effect => ({ kind: 'fly', from, to, card: null, at, ms: 450 });

function Anchors() {
  return (
    <>
      <div data-anchor="deck" />
      <div data-anchor="hand" />
      <div data-anchor="seat:1" />
      <div data-anchor="seat:2" />
      <div data-anchor="judge" />
    </>
  );
}

function setup(effects: Effect[], speed: 1 | 2 = 1, batchKey = 1) {
  const ui = (e: Effect[], s: 1 | 2, k: number) => (
    <>
      <Anchors />
      <EffectLayer effects={e} speed={s} batchKey={k} />
    </>
  );
  const r = render(ui(effects, speed, batchKey));
  return { ...r, again: (e: Effect[], s: 1 | 2, k: number) => r.rerender(ui(e, s, k)) };
}

const count = (c: HTMLElement, kind: string) => c.querySelectorAll(`[data-effect="${kind}"]`).length;

describe('EffectLayer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('an attack makes the attacker panel lunge at the target, which shakes on impact', () => {
    const animate = vi.fn();
    const orig = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animate as unknown as typeof orig;
    try {
      const { container } = setup([{ kind: 'aim', from: 1, to: 2, emoji: '🗡️', at: 0, ms: 800 }]);
      act(() => { vi.advanceTimersByTime(0); });
      expect(count(container, 'aim')).toBe(1);
      const who = animate.mock.contexts.map((el) => (el as HTMLElement).dataset.anchor);
      expect(who).toEqual(['seat:1', 'seat:2']);
      // 달려드는 쪽은 대상 방향으로 움직이는 transform이 있다
      expect(JSON.stringify(animate.mock.calls[0][0])).toContain('translate(');
      act(() => { vi.advanceTimersByTime(801); });
      expect(count(container, 'aim')).toBe(0);
    } finally {
      HTMLElement.prototype.animate = orig;
    }
  });

  it('a judge shows its reason, what it needs, and the result', () => {
    const card = { id: 'j', kind: 'rum' as const, suit: 'hearts' as const, rank: 5 as const };
    const { container } = setup([{ kind: 'judge', card, success: true, title: '⛓️ 영창 판정', need: '♥이면 탈출', result: '탈출!', good: true, at: 0, ms: 1400 }]);
    act(() => { vi.advanceTimersByTime(0); });
    const j = container.querySelector('[data-effect="judge"]') as HTMLElement;
    expect(j.textContent).toContain('⛓️ 영창 판정');
    expect(j.textContent).toContain('♥이면 탈출');
    expect(j.textContent).toContain('탈출!');
  });

  it('draws a fly effect at at=0', () => {
    const { container } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(1);
  });

  it('delays by at, halved at speed 2', () => {
    const a = setup([fly(240)]);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(a.container, 'fly')).toBe(0);
    act(() => { vi.advanceTimersByTime(240); });
    expect(count(a.container, 'fly')).toBe(1);
    a.unmount();

    const b = setup([fly(240)], 2);
    act(() => { vi.advanceTimersByTime(119); });
    expect(count(b.container, 'fly')).toBe(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(count(b.container, 'fly')).toBe(1);
  });

  it('removes an effect after at+ms', () => {
    const { container } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(1);
    act(() => { vi.advanceTimersByTime(450); });
    expect(count(container, 'fly')).toBe(0);
  });

  it('skips fly without anchors', () => {
    const { container } = setup([fly(0, 'deck', 'discard')]);
    act(() => { vi.advanceTimersByTime(10); });
    expect(count(container, 'fly')).toBe(0);
  });

  it('draws float text with tone class', () => {
    const { container } = setup([{ kind: 'float', seat: 1, text: '-1', tone: 'damage', at: 0, ms: 600 }]);
    act(() => { vi.advanceTimersByTime(0); });
    const el = container.querySelector('[data-effect="float"]')!;
    expect(el.textContent).toBe('-1');
    expect(el.classList.contains('damage')).toBe(true);
  });

  it('clears previous batch when batchKey changes', () => {
    const { container, again } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(1);
    again([], 1, 2);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(0);
  });

  it('keeps in-flight elements when rerendered with a new equal array and same batchKey', () => {
    const { container, again } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(100); });
    const el = container.querySelector('[data-effect="fly"]');
    expect(el).not.toBeNull();
    again([fly(0)], 1, 1);
    act(() => { vi.advanceTimersByTime(0); });
    expect(container.querySelector('[data-effect="fly"]')).toBe(el);
    act(() => { vi.advanceTimersByTime(350); });
    expect(count(container, 'fly')).toBe(0);
  });
  it('continues from where it was when speed changes mid-batch instead of replaying', () => {
    const { container, again } = setup([fly(0), fly(400)]);
    act(() => { vi.advanceTimersByTime(300); });
    expect(count(container, 'fly')).toBe(1);
    again([fly(0), fly(400)], 2, 1);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(1);
    // second starts in 100ms raw -> 50ms at 2x
    act(() => { vi.advanceTimersByTime(50); });
    expect(count(container, 'fly')).toBe(2);
    // the first ghost's animation keeps its original speed, so it is not cut off: it ends 150ms after the change
    act(() => { vi.advanceTimersByTime(75); });
    expect(count(container, 'fly')).toBe(2);
    act(() => { vi.advanceTimersByTime(30); });
    expect(count(container, 'fly')).toBe(1);
    act(() => { vi.advanceTimersByTime(125); });
    expect(count(container, 'fly')).toBe(0);
  });

  it('still removes a flying card when the speed changes twice while it is in the air', () => {
    const { container, again } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(300); });
    again([fly(0)], 2, 1);
    act(() => { vi.advanceTimersByTime(100); });
    // 묶음 시간으로는 이미 끝났지만(300 + 100×2) 화면의 카드는 처음 배속으로 아직 날아가는 중
    again([fly(0)], 1, 1);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(count(container, 'fly')).toBe(0);
  });

  it('clears flying cards when the effects are dropped without a new batch (fast forward)', () => {
    const { container, again } = setup([fly(0)]);
    act(() => { vi.advanceTimersByTime(100); });
    expect(count(container, 'fly')).toBe(1);
    again([], 1, 1);
    act(() => { vi.advanceTimersByTime(0); });
    expect(count(container, 'fly')).toBe(0);
  });
});
