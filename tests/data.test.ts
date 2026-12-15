import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardDistributions, emptyFilters, filterCards, isRecentPromo, rollingStart, summarizeUsage } from '../src/analysis';
import { cardBlocks } from '../src/blocks';
import { classifyAbility } from '../src/classifier';
import { database } from '../src/database';
import { abilitySchema, databaseSchema, type Event } from '../src/model';

test('出典・カード・採用実績の参照整合性を確認する', () => {
  assert.ok(database.cards.length > 0);
  assert.ok(database.events.every(event => event.adoption.length > 0));
  assert.ok(database.events.every(event => event.adoption.every(row => row.decks <= event.deckCount)));
  assert.ok(database.cards.some(card => card.printings.length > 1));
  assert.ok(database.cards.some(card => card.faces.length === 2));
  assert.ok(database.cards.some(card => card.regulation.history.some(item => item.after === 'unrestricted')));
  assert.ok(database.cards.filter(card => card.firstReleased?.slice(0, 4) === '2026').length > 0);
  assert.ok(!databaseSchema.safeParse({ ...database, cards: [...database.cards, database.cards[0]] }).success);
});

test('公式の現行殿堂一覧と、単体規制・コンビ規制の記録を分ける', () => {
  assert.equal(database.cards.filter(card => card.regulation.current === 'hall').length, 86);
  assert.equal(database.cards.filter(card => card.regulation.current === 'premium').length, 41);
  assert.equal(database.combinationRestrictions.filter(rule => rule.endedOn === null).length, 1);
  assert.ok(database.cards.flatMap(card => card.regulation.history).some(rule => rule.effectiveOn === '2004-03-15'));
});

test('商品年度でブロックを判定し、年をまたぐ初出と再録を区別する', () => {
  const debut = database.cards.find(card => card.printings.some(print => print.id === 'dm24ex4-019'))!;
  assert.equal(debut.firstReleased, '2025-03-15');
  assert.equal(cardBlocks(debut).debut, '2024');
  assert.equal(filterCards([debut], { ...emptyFilters, year: '2025', block: '2024', blockDebut: true }, new Set()).length, 1);
  assert.equal(filterCards([debut], { ...emptyFilters, block: '2025' }, new Set()).length, 0);

  const reprint = database.cards.find(card => card.id === 'onimaru-piriodo')!;
  assert.equal(cardBlocks(reprint).debut, '2023');
  assert.equal(filterCards([reprint], { ...emptyFilters, block: '2026' }, new Set()).length, 1);
  assert.equal(filterCards([reprint], { ...emptyFilters, block: '2026', blockDebut: true }, new Set()).length, 0);
  assert.equal(cardBlocks({ ...debut, firstReleased: null }).debut, undefined);
  assert.ok(!database.products.some(product => product.id === 'dm26rp4'));
});

test('全国大会の全参加者と大会上位の採用集計を混ぜない', () => {
  const start = '2025-03-29';
  const complete = summarizeUsage(database.events, 'advanced', start, start, 'all_participants');
  const topCut = summarizeUsage(database.events, 'advanced', start, start, 'top_cut');
  assert.equal(complete.deckCount, 57);
  assert.equal(topCut.deckCount, 0);
  const national = summarizeUsage(database.events, 'original', '2026-03-21', '2026-03-21', 'all_participants');
  assert.equal(national.deckCount, 61);
  assert.deepEqual(national.records.find(record => record.cardId === 'one-note-fairy'), {
    cardId: 'one-note-fairy', decks: 24, copies: 88, denominator: 61, rate: 24 / 61,
  });
  const partial = summarizeUsage(database.events, 'advanced', '2026-03-21', '2026-03-21', 'participants_sample');
  assert.equal(partial.deckCount, 60);
  assert.equal(partial.sample[0].publishedDeckCount, 61);
  assert.equal(summarizeUsage(database.events, 'advanced', '2026-03-21', '2026-03-21', 'all_participants').deckCount, 0);
});

test('追加の公開カードと上位デッキが出典を持ち、能力原文を同梱しない', () => {
  assert.ok(database.cards.some(card => card.printings.some(printing => printing.id === 'promoy24-035')));
  const humpty = database.cards.find(card => card.printings.some(printing => printing.id === 'dm24ex1-050'))!;
  assert.equal(humpty.faces[0].abilityCoverage, 'complete');
  assert.ok(humpty.faces[0].abilities.some(ability => ability.effects.some(effect => effect.kind === 'discard')));
  assert.ok(database.cards.every(card => card.faces.every(face => face.abilities.every(ability => !ability.rawText))));
  const niigata = database.events.find(event => event.id === 'dmscs09-niigata')!;
  assert.equal(niigata.deckCount, 12);
  assert.equal(niigata.format, 'original');
  const fukuoka = database.events.find(event => event.id === 'dmscs09-fukuoka')!;
  assert.equal(fukuoka.deckCount, 8);
  assert.equal(fukuoka.format, 'advanced');
});

test('プロモの対象を公式カード番号のY24以降で判定する', () => {
  assert.equal(isRecentPromo('P35/Y24'), true);
  assert.equal(isRecentPromo('P5/Y25'), true);
  assert.equal(isRecentPromo('P1/Y26'), true);
  assert.equal(isRecentPromo('P36/Y23'), false);
  assert.equal(isRecentPromo('12/25/2025'), false);
  const filter = { ...emptyFilters, recentPromo: true, search: 'Ｐ３５／Ｙ２４' };
  const results = filterCards(database.cards, filter, new Set());
  assert.equal(results.length, 1);
  assert.ok(results[0].printings.some(printing => printing.id === 'promoy24-035' && printing.collectorNumber === 'P35/Y24'));
  assert.ok(results[0].printings.some(printing => printing.id === 'dm24rp3-005'));
  const special = database.cards.flatMap(card => card.printings).find(printing => printing.id === 'promoy24-spd1205');
  assert.ok(special);
  assert.equal(isRecentPromo(special.collectorNumber), false);
});

test('ツインパクトは同じ面のコスト・文明・タイプで絞り込む', () => {
  const twinpact = database.cards.find(card => card.id === 'blue-impulse')!;
  const cards = [twinpact];
  const search = { ...emptyFilters, search: '真実を見極めよ、ジョニー' };
  assert.equal(filterCards(cards, { ...search, cost: '7', civilization: '水', type: '呪文' }, new Set()).length, 1);
  assert.equal(filterCards(cards, { ...search, cost: '10', civilization: '水', type: '呪文' }, new Set()).length, 0);
});

test('採用率は大会・母集団・ゾーンを混ぜず、未調査と確認済み0件を区別する', () => {
  const common: Event = {
    id: 'test', name: '集計用テスト', date: '2025-01-01', format: 'original', scope: 'top_cut',
    zone: 'main', sampleLabel: 'テスト', deckCount: 8, sourceId: 'test',
    adoption: [{ cardId: 'a', decks: 2, copies: 6 }, { cardId: 'zero', decks: 0, copies: 0 }],
  };
  const sample: Event[] = [common, { ...common, deckCount: 4, adoption: [{ cardId: 'a', decks: 1, copies: 2 }] },
    { ...common, format: 'advanced' }, { ...common, scope: 'all_participants' }, { ...common, zone: 'all' }];
  const usage = summarizeUsage(sample, 'original', '2024-01-01', '2026-01-01');
  assert.equal(usage.deckCount, 12);
  assert.deepEqual(usage.records, [
    { cardId: 'a', decks: 3, copies: 8, denominator: 12, rate: .25 },
    { cardId: 'zero', decks: 0, copies: 0, denominator: 8, rate: 0 },
  ]);
  assert.equal(rollingStart('2024-02-29'), '2021-02-28');
});

test('分布はカード面でコストを、カードごとに重複を除いて能力を数える', () => {
  const summary = cardDistributions(database.cards);
  assert.equal(summary.bins.reduce((sum, [, amount]) => sum + amount, 0) + summary.unknownCosts, summary.totalFaces);
  assert.ok(summary.classified > 0);
  assert.ok(summary.unclassified > 0);
  assert.ok(summary.categories.every(([, amount]) => amount <= database.cards.length));
});

test('確定できる能力だけを構造化し、複合条件を含む原文を未分類のまま保存する', () => {
  const exact = classifyAbility('tested', 'このクリーチャーが出た時、カードを２枚引いてもよい。');
  assert.equal(exact.review, 'classified');
  assert.equal(exact.optionality, 'optional');
  assert.equal(exact.effects[0].quantity?.max, 2);
  const composite = 'カードを２枚引く。その後、あなたの手札を１枚捨てる。';
  const unknown = classifyAbility('tested', composite);
  assert.equal(unknown.review, 'unclassified');
  assert.equal(unknown.rawText, composite);
  assert.deepEqual(unknown.effects, []);
  assert.ok(!abilitySchema.safeParse({ ...unknown, effects: exact.effects }).success);
});
