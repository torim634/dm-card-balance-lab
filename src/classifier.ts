import type { Ability } from './model';

type Effect = Ability['effects'][number];
type Match = {
  effect: Effect;
  optional: boolean;
};

function measured(kind: Effect['kind'], value: string, unit: string, target: string, range = false, restriction: string | null = null): Effect | null {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) return null;
  return { kind, quantity: { min: range ? 0 : amount, max: amount, unit }, target, restriction };
}

function simpleEffect(text: string): Match | null {
  // Each rule consumes the complete effect. A prefix match could discard a restriction or a second effect.
  const draw = text.match(/^(?:自分は、?)?カードを([1-9]\d*)枚(まで)?引(く|いてもよい)$/);
  if (draw) {
    const effect = measured('draw', draw[1], '枚', '自分', Boolean(draw[2]));
    return effect && { effect, optional: draw[3] !== 'く' };
  }

  const ramp = text.match(/^自分の山札の上から([1-9]\d*)枚(まで)?を(タップして)?マナゾーンに置(く|いてもよい)$/);
  if (ramp) {
    const effect = measured('ramp', ramp[1], '枚', '自分の山札の上', Boolean(ramp[2]), ramp[3] ? 'タップして置く' : null);
    return effect && { effect, optional: ramp[4] !== 'く' };
  }

  const removal = text.match(/^(相手|自分)の(パワー(?:0|[1-9]\d*)以下の)?クリーチャーを([1-9]\d*)体(まで)?(?:選び、)?(破壊する|破壊してもよい|持ち主の手札に戻す|持ち主の手札に戻してもよい)$/);
  if (removal) {
    const kind = removal[5].startsWith('破壊') ? 'destroy' : 'bounce';
    const effect = measured(kind, removal[3], '体', removal[1] + 'のクリーチャー', Boolean(removal[4]), removal[2]?.slice(0, -1) ?? null);
    return effect && { effect, optional: removal[5].endsWith('もよい') };
  }
  return null;
}

export function classifyAbility(id: string, rawText: string): Ability {
  const base: Ability = {
    id, rawText, review: 'unclassified', summary: null, timing: null, condition: null,
    additionalCost: null, frequency: null, optionality: null, duration: null, effects: [],
  };
  const text = rawText.normalize('NFKC').trim().replace(/。$/, '');

  const trigger = text.match(/^(このクリーチャーが(?:バトルゾーンに)?出た時|このクリーチャーが攻撃する時|自分のターンのはじめに|自分のターンの終わりに|相手のターンの終わりに)、/);
  const match = simpleEffect(trigger ? text.slice(trigger[0].length) : text);
  if (match) {
    return {
      ...base, review: 'classified', timing: trigger?.[1] ?? null,
      optionality: match.optional ? 'optional' : 'mandatory',
      effects: [match.effect],
    };
  }

  const breaker = text.match(/^([WTQ])・ブレイカー$/);
  if (breaker) {
    const amount = { W: 2, T: 3, Q: 4 }[breaker[1] as 'W' | 'T' | 'Q'];
    return {
      ...base, review: 'classified', timing: '相手のシールドをブレイクする時', optionality: 'not-applicable',
      effects: [{ kind: 'breaker', quantity: { min: amount, max: amount, unit: '枚' }, target: '相手のシールド', restriction: null }],
    };
  }
  return base;
}
