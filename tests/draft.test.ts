import assert from 'node:assert/strict';
import { test } from 'node:test';
import { database } from '../src/database';
import { classifyAbility } from '../src/classifier';
import { blankDraft, compareDraftFace, decodeDraft, encodeDraft, readFixedNumber } from '../src/draft';
import { evaluateFace } from '../src/evaluation';

test('JSONで編集中の面を復元し、単面の書き出しに非表示の下書きを含めない', () => {
  const draft = blankDraft();
  draft.faces[0].name = '実験用のカード';
  draft.faces[1].abilityText = '作業中';
  assert.deepEqual(decodeDraft(encodeDraft(draft, true), true), draft);
  const single = decodeDraft(encodeDraft(draft));
  assert.equal(single?.faces[0].name, '実験用のカード');
  assert.equal(single?.faces[1].abilityText, '');
  assert.deepEqual(decodeDraft(encodeDraft(draft, true)), draft);
  draft.layout = 'twinpact';
  assert.deepEqual(decodeDraft(encodeDraft(draft)), draft);
  assert.equal(decodeDraft('{"version":2,"layout":"twinpact","faces":[]}'), null);
  assert.equal(decodeDraft('{invalid}'), null);
});

test('コスト・タイプ・文明を面単位で照合する', () => {
  const draft = { ...blankDraft().faces[0], type: '呪文', cost: '７', civilizations: ['水'] as const };
  const face = { ...draft, civilizations: [...draft.civilizations] };
  const compare = compareDraftFace(face, database.cards, true);
  assert.ok(compare.examples.some(example => example.cardId === 'blue-impulse' && example.faceId === 'back'));
  assert.ok(!compare.examples.some(example => example.cardId === 'blue-impulse' && example.faceId === 'front'));
  assert.equal(compareDraftFace({ ...face, civilizations: [] }, database.cards, true).ready, false);
  assert.ok(compareDraftFace({ ...face, civilizations: [] }, database.cards, false).count >= compare.count);
});

test('変動パワーと未確認の能力を、それぞれの比較の分母から外す', () => {
  const card = database.cards.find(entry => entry.id === '5000vt')!;
  const face = { ...card.faces[0], cost: 3 };
  const reference = [
    { ...card, id: 'one', faces: [{ ...face, power: '2000' }] },
    { ...card, id: 'two', faces: [{ ...face, power: '3000+', abilityCoverage: 'partial' as const }] },
    { ...card, id: 'three', faces: [{ ...face, power: '4000' }] },
  ];
  const draft = { ...blankDraft().faces[0], type: 'クリーチャー', cost: '3',
    power: '3500', civilizations: ['水' as const], abilityText: 'カードを６枚引く。' };
  const compare = compareDraftFace(draft, reference, true);
  assert.equal(compare.count, 3);
  assert.deepEqual(compare.powerRange, { min: 2000, median: 3000, max: 4000, count: 2 });
  assert.deepEqual(compare.frequencies, [{ kind: 'draw', faces: 0, total: 2 }]);
  assert.equal(readFixedNumber('−５０００', true), -5000);
  assert.equal(readFixedNumber('-1'), null);
});

test('効果量は同じ種類と単位の記録済み上限で比較する', () => {
  const draft = { ...blankDraft().faces[0], type: '呪文', cost: '3',
    civilizations: ['水' as const], abilityText: 'カードを６枚引く。' };
  const reference = database.cards.find(card => card.id === 'energy-light')!;
  const compare = compareDraftFace(draft, [reference], true);
  assert.deepEqual(compare.amounts, [{ abilityId: 'draft-1', kind: 'draw', unit: '枚', input: 6, min: 2, max: 2, count: 1 }]);
});

test('実データの少数の比較例から範囲を表示し、パーセンタイルを保留する', () => {
  const draft = { ...blankDraft().faces[0], type: '呪文', cost: '2',
    civilizations: ['自然' as const], abilityText: '自分の山札の上から６枚をマナゾーンに置く。' };
  const result = compareDraftFace(draft, database.cards, true).evaluation.effects[0].metric;
  assert.equal(result?.position, 'above');
  assert.equal(result.count, 3);
  assert.equal(result.percentile, null);
  assert.deepEqual(new Set(result.examples.map(example => example.cardId)), new Set(['fairy-life', 'fairy-re-life', 'pixie-life']));
});

test('パーセンタイルは同値の半数を加え、少数の収録例では保留する', () => {
  const sample = [1000, 2000, 2000, 3000, 4000].map((power, index) => ({
    cardId: 'test-' + index, faceId: 'front', name: '例 ' + index, power, complete: true, abilities: [],
  }));
  assert.equal(evaluateFace(2000, [], 'クリーチャー', sample).power.metric?.percentile, 40);
  assert.equal(evaluateFace(0, [], 'クリーチャー', sample).power.metric?.position, 'below');
  assert.equal(evaluateFace(9000, [], 'クリーチャー', sample).power.metric?.percentile, 100);
  assert.equal(evaluateFace(2000, [], 'クリーチャー', sample.slice(0, 4)).power.metric?.percentile, null);
  assert.equal(evaluateFace(null, [], 'クリーチャー', sample).power.metric, null);
});

test('効果量の評価には同じ条件の単独効果を持つ確認済みの面だけを用いる', () => {
  const draw = classifyAbility('draft-1', 'カードを２枚引く。');
  const target = { ...draw, timing: '呪文の解決時' };
  const face = { cardId: 'draw', faceId: 'front', name: '参考カード', complete: true, power: null };
  const sample = [
    { ...face, abilities: [target, { ...target, id: 'duplicate' }] },
    { ...face, cardId: 'trigger', abilities: [{ ...target, timing: '出た時' }] },
    { ...face, cardId: 'unknown', abilities: [draw] },
    { ...face, cardId: 'condition', abilities: [{ ...target, condition: '自分の手札がない場合' }] },
    { ...face, cardId: 'optional', abilities: [{ ...target, optionality: 'optional' as const }] },
    { ...face, cardId: 'range', abilities: [{ ...target, effects: [{ ...target.effects[0], quantity: { min: 0, max: 3, unit: '枚' } }] }] },
    { ...face, cardId: 'incomplete', complete: false, abilities: [target] },
    { ...face, cardId: 'multiple', abilities: [{ ...target, effects: [...target.effects, ...target.effects] }] },
  ];
  const { effects } = evaluateFace(null, [draw, classifyAbility('draft-2', 'カードを２枚引き、手札を１枚捨てる。')], '呪文', sample);
  assert.deepEqual(effects[0].metric?.examples.map(example => example.cardId), ['draw']);
  assert.equal(effects[0].metric?.count, 1);
  assert.equal(effects[0].metric?.position, 'within');
  assert.equal(effects[1].input, null);
  assert.equal(effects[1].metric, null);
});
