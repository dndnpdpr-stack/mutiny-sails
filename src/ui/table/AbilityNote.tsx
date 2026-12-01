import { useState } from 'react';
import type { Action, PlayerView } from '../../engine/types';
import { CardFace } from './Card';
import { Note } from './PromptNote';

/** 도로시: 회복시킬 수 있는 다친 사람 (나 포함) */
export function dorothyTargets(view: PlayerView): number[] {
  return view.seats.filter((s) => s.alive && s.hp < s.maxHp).map((s) => s.seat);
}

/** 키키: 장비가 있는 살아있는 사람 */
export function kikiTargets(view: PlayerView): number[] {
  return view.seats.filter((s) => s.alive && s.equipment.length > 0).map((s) => s.seat);
}

/** 폴리: 역할을 아직 모르는 살아있는 다른 사람 (선장은 이미 공개) */
export function pollyTargets(view: PlayerView): number[] {
  return view.seats.filter((s) => s.alive && s.seat !== view.you && s.role === null).map((s) => s.seat);
}

/** 선의 도로시: 버릴 손패 2장과 회복시킬 사람(나 포함)을 고른다 */
export function DorothyNote(p: { view: PlayerView; send: (a: Action) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < 2 ? [...picked, id] : picked);
  const ready = picked.length === 2;
  return (
    <Note title="선의 도로시: 손패 2장을 버리고 체력 1을 회복시켜요">
      <p>{ready ? '회복시킬 사람을 고르세요' : `버릴 손패 2장을 고르세요 (${picked.length}/2)`}</p>
      <div className="note-cards">
        {p.view.myHand.map((c) => (
          <CardFace key={c.id} card={c} size="sm" selected={picked.includes(c.id)} onClick={() => toggle(c.id)} />
        ))}
      </div>
      {dorothyTargets(p.view).map((t) => (
        <button
          type="button"
          key={t}
          disabled={!ready}
          onClick={() => {
            p.send({ type: 'useAbility', cardIds: picked, target: t });
            p.onClose();
          }}
        >
          {t === p.view.you ? '나' : p.view.seats[t].name}
        </button>
      ))}
      <button type="button" onClick={p.onClose}>
        취소
      </button>
    </Note>
  );
}

/** 원숭이 조련사 키키: 버릴 손패 1장과 버리게 할 장비 1장을 고른다 */
export function KikiNote(p: { view: PlayerView; send: (a: Action) => void; onClose: () => void }) {
  const [mine, setMine] = useState<string | null>(null);
  const pick = (target: number, targetCardId: string) => {
    if (!mine) return;
    p.send({ type: 'useAbility', cardIds: [mine], target, targetCardId });
    p.onClose();
  };
  return (
    <Note title="원숭이 조련사 키키: 손패 1장을 버리고 장비 1장을 버리게 해요">
      <p>{mine ? '버리게 할 장비를 고르세요' : '먼저 버릴 손패를 고르세요'}</p>
      <div className="note-cards">
        {p.view.myHand.map((c) => (
          <CardFace key={c.id} card={c} size="sm" selected={mine === c.id} onClick={() => setMine(mine === c.id ? null : c.id)} />
        ))}
      </div>
      {kikiTargets(p.view).map((t) => (
        <div key={t} className="note-gear">
          <b>{p.view.seats[t].name}</b>
          <div className="note-cards">
            {p.view.seats[t].equipment.map((c) => (
              <CardFace key={c.id} card={c} size="sm" dim={!mine} onClick={() => pick(t, c.id)} />
            ))}
          </div>
        </div>
      ))}
      <button type="button" onClick={p.onClose}>
        취소
      </button>
    </Note>
  );
}

/** 수다쟁이 폴리: 버릴 손패 2장과 역할을 볼 사람을 고른다 */
export function PollyNote(p: { view: PlayerView; send: (a: Action) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length < 2 ? [...picked, id] : picked);
  const ready = picked.length === 2;
  return (
    <Note title="수다쟁이 폴리: 손패 2장을 버리고 역할을 몰래 봐요">
      <p>{ready ? '역할을 볼 사람을 고르세요' : `버릴 손패 2장을 고르세요 (${picked.length}/2)`}</p>
      <div className="note-cards">
        {p.view.myHand.map((c) => (
          <CardFace key={c.id} card={c} size="sm" selected={picked.includes(c.id)} onClick={() => toggle(c.id)} />
        ))}
      </div>
      {pollyTargets(p.view).map((t) => (
        <button
          type="button"
          key={t}
          disabled={!ready}
          onClick={() => {
            p.send({ type: 'useAbility', cardIds: picked, target: t });
            p.onClose();
          }}
        >
          {p.view.seats[t].name}
        </button>
      ))}
      <button type="button" onClick={p.onClose}>
        취소
      </button>
    </Note>
  );
}
