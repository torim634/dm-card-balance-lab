import type { Ability } from './model';

type Effect = Ability['effects'][number];
type ReferenceFace = {
  cardId: string;
  faceId: string;
  name: string;
  power: number | null;
  complete: boolean;
  abilities: Ability[];
};
type Observation = Pick<ReferenceFace, 'cardId' | 'faceId' | 'name'> & { value: number };

export const minimumRankSample = 5;

function measure(input: number, observations: Observation[]) {
  if (observations.length === 0) return null;

  const sorted = [...observations].sort((a, b) => a.value - b.value);
  const min = sorted[0].value;
  const max = sorted[sorted.length - 1].value;
  const lower = sorted.filter(item => item.value < input).length;
  const equal = sorted.filter(item => item.value === input).length;
  const count = sorted.length;

  return {
    input, min, max, count,
    position: input < min ? 'below' as const : input > max ? 'above' as const : 'within' as const,
    percentile: count >= minimumRankSample ? Math.round(100 * (lower + equal / 2) / count) : null,
    examples: sorted.sort((a, b) => Math.abs(a.value - input) - Math.abs(b.value - input)
      || a.name.localeCompare(b.name, 'ja')).slice(0, 4),
  };
}

export type ComparisonMetric = NonNullable<ReturnType<typeof measure>>;

const timingAliases: Record<string, string> = {
  'このクリーチャーが出た時': '出た時',
  'このクリーチャーがバトルゾーンに出た時': '出た時',
  'このクリーチャーが攻撃する時': '攻撃する時',
  '自分のターンのはじめに': '自分のターンの開始時',
  '自分のターンの初めに': '自分のターンの開始時',
  '自分のターンの終わりに': '自分のターンの終了時',
  '相手のターンの終わりに': '相手のターンの終了時',
  '相手のシールドをブレイクする時': 'シールドをブレイクする時',
};

function normalizeField(value: string | null) {
  return value?.normalize('NFKC').trim().replace(/\s+/g, '') || null;
}

function describeEffect(ability: Ability, type: string, fromDraft: boolean) {
  if (ability.review !== 'classified' || ability.effects.length !== 1 || !ability.optionality) return null;
  const effect: Effect = ability.effects[0];
  const quantity = effect.quantity;
  if (quantity?.min == null || quantity.max == null || quantity.formula) return null;

  const rawTiming = normalizeField(ability.timing) ?? (fromDraft && type === '呪文' ? '呪文の解決時' : null);
  const rawTarget = normalizeField(effect.target);
  if (!rawTiming || !rawTarget) return null;
  const timing = timingAliases[rawTiming] ?? rawTiming;
  const target = rawTarget === '自分の山札の一番上' ? '自分の山札の上' : rawTarget;
  const amount = quantity.min === quantity.max ? 'fixed' : quantity.min;

  const signature = JSON.stringify([effect.kind, quantity.unit, amount, timing, target, ability.optionality,
    ...[effect.restriction, ability.condition, ability.additionalCost, ability.frequency, ability.duration].map(normalizeField)]);
  return { signature, input: quantity.max, unit: quantity.unit, kind: effect.kind };
}

export function evaluateFace(power: number | null, abilities: Ability[], type: string, sample: ReferenceFace[]) {
  const powers = sample.flatMap(({ cardId, faceId, name, power: value }) =>
    value === null ? [] : [{ cardId, faceId, name, value }]);

  const referenceEffects = new Map<string, Observation[]>();
  for (const { cardId, faceId, name, abilities, complete } of sample) {
    if (!complete) continue;
    const faceAmounts = new Map<string, number>();
    for (const ability of abilities) {
      const effect = describeEffect(ability, type, false);
      if (!effect) continue;
      const previous = faceAmounts.get(effect.signature);
      faceAmounts.set(effect.signature, previous === undefined ? effect.input : Math.max(previous, effect.input));
    }
    for (const [signature, value] of faceAmounts) {
      const observations = referenceEffects.get(signature) ?? [];
      observations.push({ cardId, faceId, name, value });
      referenceEffects.set(signature, observations);
    }
  }

  return {
    power: { count: powers.length, metric: power === null ? null : measure(power, powers) },
    effects: abilities.map((ability, index) => {
      const input = describeEffect(ability, type, true);
      return {
        id: ability.id, line: index + 1, input,
        metric: input ? measure(input.input, referenceEffects.get(input.signature) ?? []) : null,
      };
    }),
  };
}
