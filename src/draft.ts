import { z } from 'zod';
import { classifyAbility } from './classifier';
import { evaluateFace } from './evaluation';
import { civilizations, effectLabels, type Ability, type Card } from './model';

const faceSchema = z.strictObject({
  name: z.string(),
  type: z.string(),
  civilizations: z.array(z.enum(civilizations)).refine(items => new Set(items).size === items.length),
  cost: z.string(),
  power: z.string(),
  races: z.string(),
  abilityText: z.string(),
});
const documentSchema = z.strictObject({
  version: z.literal(1),
  layout: z.enum(['single', 'twinpact']),
  faces: z.array(faceSchema).min(1).max(2),
}).refine(data => data.layout === 'single' || data.faces.length === 2);

export type DraftFace = z.infer<typeof faceSchema>;
export type Draft = { layout: 'single' | 'twinpact'; faces: [DraftFace, DraftFace] };
export type EffectKind = keyof typeof effectLabels;
export const storageKey = 'dm-balance-lab-draft-v1';

function blankFace(): DraftFace {
  return { name: '', type: '', civilizations: [], cost: '', power: '', races: '', abilityText: '' };
}

export function blankDraft(): Draft {
  return { layout: 'single', faces: [blankFace(), blankFace()] };
}

export function activeDraftFaces(draft: Draft) {
  return draft.layout === 'single' ? draft.faces.slice(0, 1) : draft.faces;
}

export function encodeDraft(draft: Draft, forStorage = false) {
  if (forStorage) return JSON.stringify({ version: 1, ...draft });
  return JSON.stringify({ version: 1, layout: draft.layout, faces: activeDraftFaces(draft) }, null, 2) + '\n';
}

export function decodeDraft(serialized: string, fromStorage = false): Draft | null {
  try {
    const raw: unknown = JSON.parse(serialized);
    if (fromStorage) {
      const stored = z.strictObject({
        version: z.literal(1), layout: z.enum(['single', 'twinpact']),
        faces: z.tuple([faceSchema, faceSchema]),
      }).safeParse(raw);
      return stored.success ? { layout: stored.data.layout, faces: stored.data.faces } : null;
    }
    const document = documentSchema.safeParse(raw);
    if (!document.success) return null;
    return { layout: document.data.layout, faces: [document.data.faces[0], document.data.faces[1] ?? blankFace()] };
  } catch {
    return null;
  }
}

export function readFixedNumber(value: string | null, allowNegative = false) {
  const text = value?.normalize('NFKC').trim().replace(/^−/, '-') ?? '';
  if (!(allowNegative ? /^-?\d+$/.test(text) : /^\d+$/.test(text))) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) ? number : null;
}

export function draftAbilities(face: DraftFace) {
  return face.abilityText.split(/\r?\n/).map(text => text.trim()).filter(Boolean)
    .map((text, index) => classifyAbility('draft-' + (index + 1), text));
}

function effectKinds(abilities: Ability[]) {
  return new Set(abilities.flatMap(ability => ability.effects.map(effect => effect.kind)));
}

function comparableAmounts(abilities: Ability[], reference: Ability[]) {
  const observations = reference.flatMap(ability => ability.effects);
  return abilities.flatMap(ability => ability.effects.flatMap(effect => {
    const quantity = effect.quantity;
    if (quantity?.max == null || quantity.formula) return [];
    const upperBounds = observations.flatMap(row =>
      row.kind === effect.kind && row.quantity?.unit === quantity.unit
        && row.quantity.max != null && !row.quantity.formula ? [row.quantity.max] : []);
    if (!upperBounds.length) return [];
    return [{
      abilityId: ability.id, kind: effect.kind, unit: quantity.unit, input: quantity.max,
      min: upperBounds.reduce((lowest, value) => Math.min(lowest, value)),
      max: upperBounds.reduce((highest, value) => Math.max(highest, value)), count: upperBounds.length,
    }];
  }));
}

export function compareDraftFace(draft: DraftFace, cards: Card[], sameCivilizations: boolean) {
  const cost = readFixedNumber(draft.cost);
  const type = draft.type.trim().normalize('NFKC');
  const ready = cost !== null && Boolean(type) && (!sameCivilizations || draft.civilizations.length > 0);
  const abilities = draftAbilities(draft);
  const effects = effectKinds(abilities);
  const power = readFixedNumber(draft.power, true);
  const sample = ready ? cards.flatMap(card => card.faces
    .filter(face => face.cost === cost && face.type?.normalize('NFKC') === type
      && (!sameCivilizations || (face.civilizations?.length === draft.civilizations.length
        && draft.civilizations.every(civ => face.civilizations?.includes(civ)))))
    .map(face => ({
      cardId: card.id, faceId: face.id, name: face.name, power: readFixedNumber(face.power, true),
      civilizations: face.civilizations, effects: effectKinds(face.abilities), abilities: face.abilities,
      complete: face.abilityCoverage === 'complete' && face.abilities.every(ability => ability.review === 'classified'),
    }))) : [];
  const knownPowers = sample.flatMap(face => face.power === null ? [] : [face.power]).sort((a, b) => a - b);
  const middle = Math.floor(knownPowers.length / 2);
  const powerRange = knownPowers.length ? {
    min: knownPowers[0],
    median: knownPowers.length % 2 ? knownPowers[middle] : (knownPowers[middle - 1] + knownPowers[middle]) / 2,
    max: knownPowers[knownPowers.length - 1],
    count: knownPowers.length,
  } : null;
  const complete = sample.filter(face => face.complete);
  const frequencies = [...effects].map(kind => ({
    kind, faces: complete.filter(face => face.effects.has(kind)).length, total: complete.length,
  }));
  const amounts = comparableAmounts(abilities, sample.flatMap(face => face.abilities));
  const examples = sample.map(face => ({
    ...face,
    overlaps: [...effects].filter(kind => face.effects.has(kind)),
    distance: power !== null && face.power !== null ? Math.abs(power - face.power) : Number.POSITIVE_INFINITY,
  })).sort((a, b) =>
    b.overlaps.length - a.overlaps.length || a.distance - b.distance || a.name.localeCompare(b.name, 'ja'));
  const evaluation = evaluateFace(power, abilities, type, sample);
  return { ready, abilities, count: sample.length, completeCount: complete.length, power, powerRange, frequencies, amounts, examples, evaluation };
}
