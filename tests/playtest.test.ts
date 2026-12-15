import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankDraft } from '../src/draft';
import { combinePlaytests, createAttempt, decodePlaytests, draftRevision, encodePlaytests, summarizePlaytests,
  type PlaytestSetup } from '../src/playtest';

const setup: PlaytestSetup = { format: 'original', deck: '使用デッキA', opponent: '相手デッキB',
  control: '比較用のカード', copies: 4, initiative: 'first' };

test('対戦ペアをカードの版と対戦条件で集計し、記録の再読み込みで重複を防ぐ', () => {
  const draft = blankDraft();
  assert.equal(draftRevision(draft), null);
  draft.faces[0] = { ...draft.faces[0], name: '比較用の試作', type: 'クリーチャー', cost: '3', power: '4000' };
  const early = draftRevision(draft)!;
  draft.faces[0].power = '5000';
  const later = draftRevision(draft)!;
  assert.notEqual(early, later);
  const a = createAttempt(early, setup, 'win', 'loss');
  const b = createAttempt(early, setup, 'draw', 'win');
  const c = createAttempt(later, setup, 'win', 'draw');
  const other = createAttempt(later, { ...setup, initiative: 'second' }, 'loss', 'win');
  const advanced = createAttempt(later, { ...setup, format: 'advanced' }, 'loss', 'win');
  assert.ok(a.success && b.success && c.success && other.success && advanced.success);
  const records = [a.data, b.data, c.data, other.data, advanced.data];
  const restored = decodePlaytests(encodePlaytests(records));
  assert.equal(combinePlaytests(records, restored).length, 5);
  assert.equal(createAttempt(later, { ...setup, opponent: '  ' }, 'win', 'loss').success, false);
  const summary = summarizePlaytests(restored, setup);
  assert.equal(summary.length, 2);
  const row = summary.find(row => row.revision === early)!;
  assert.deepEqual([row.count, row.customWins, row.controlWins, row.customBetter, row.controlBetter], [2, 1, 1, 1, 1]);
  assert.equal(summarizePlaytests(restored, { ...setup, initiative: 'second' })[0].count, 1);
  assert.equal(summarizePlaytests(restored, { ...setup, copies: 2 }).length, 0);
  assert.throws(() => combinePlaytests(records, [{ ...a.data, customResult: 'loss' }]));
});
