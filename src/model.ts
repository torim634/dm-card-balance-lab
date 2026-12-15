import { z } from 'zod';

export const formats = ['original', 'advanced'] as const;
export type Format = typeof formats[number];
export const formatLabels = { original: 'オリジナル', advanced: 'アドバンス' };
export const civilizations = ['光', '水', '闇', '火', '自然', 'ゼロ'] as const;
export const statuses = ['unrestricted', 'hall', 'premium'] as const;
export const statusLabels = { unrestricted: '規制なし', hall: '殿堂入り', premium: 'プレミアム殿堂' };
export const blocks = ['2023', '2024', '2025', '2026'] as const;
export type Block = typeof blocks[number];
export const blockLabels: Record<Block, string> = {
  '2023': 'アビス・レボリューション', '2024': '王道篇', '2025': '王道W', '2026': '逆札篇',
};

export const effectLabels = {
  draw: 'ドロー', destroy: '破壊', discard: '手札破壊', bounce: '手札へ戻す',
  ramp: 'マナ加速', cheat: 'コストを支払わずに出す', reduction: 'コスト軽減',
  breaker: '複数ブレイク', shield: 'シールド操作', keyword: 'キーワード能力',
  restrict: '行動制限', protect: '保護', power: 'パワー変化',
  search: 'サーチ', graveyard: '墓地操作', other: 'その他',
};
const zoneLabels = { main: 'メインデッキ', all: 'デッキ・外部ゾーン' };
export { zoneLabels };
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const count = z.number().int().nonnegative();
const date = z.iso.date();
const url = z.url({ protocol: /^https$/ });
const note = z.string().min(1).nullable();

export const abilitySchema = z.object({
  id, review: z.enum(['classified', 'unclassified']),
  summary: note,
  rawText: note.optional(),
  timing: note,
  condition: note,
  additionalCost: note,
  frequency: note,
  optionality: z.enum(['optional', 'mandatory', 'mixed', 'not-applicable']).nullable(),
  duration: note,
  effects: z.array(z.object({
    kind: z.enum(Object.keys(effectLabels) as (keyof typeof effectLabels)[]),
    quantity: z.object({
      min: count.nullable(),
      max: count.nullable(),
      unit: z.string().min(1),
      formula: note.optional(),
    }).nullable(),
    target: note,
    restriction: note,
  })),
}).superRefine((ability, ctx) => {
  if ((ability.review === 'classified') !== (ability.effects.length > 0)) {
    ctx.addIssue({ code: 'custom', message: '分類済みの能力にのみ確定した効果を登録できます。' });
  }
  for (const [i, { quantity }] of ability.effects.entries()) {
    if (quantity?.min != null && quantity.max != null && quantity.min > quantity.max) {
      ctx.addIssue({ code: 'custom', path: ['effects', i, 'quantity'], message: '効果量の範囲が逆です。' });
    }
  }
});
export type Ability = z.infer<typeof abilitySchema>;

const sourceSchema = z.object({
  id, title: z.string().min(1), url,
  publisher: z.string().min(1),
  description: z.string().min(1),
  group: z.enum(['official', 'secondary', 'policy']),
});
const formatSchema = z.enum(formats);
const statusSchema = z.enum(statuses);
const cardSchema = z.object({
  id, name: z.string().min(1), searchNames: z.array(z.string()).default([]),
  firstReleased: date.nullable(),
  layout: z.enum(['single', 'twinpact', 'double-sided', 'multipart']).nullable(),
  sourceIds: z.array(id).min(1),
  legalFormats: z.array(formatSchema).nullable(),
  regulation: z.object({
    current: statusSchema.nullable(),
    history: z.array(z.object({
      effectiveOn: date,
      before: statusSchema.nullable(),
      after: statusSchema,
      formats: z.array(formatSchema).min(1).nullable(),
      sourceId: id,
    })),
  }),
  faces: z.array(z.object({
    id, name: z.string().min(1),
    type: note,
    civilizations: z.array(z.enum(civilizations)).nullable(),
    cost: count.nullable(),
    power: z.string().min(1).nullable(),
    alternatePower: z.object({ label: z.string().min(1), value: z.string().min(1) }).optional(),
    races: z.array(z.string().min(1)).nullable(),
    abilityCoverage: z.enum(['complete', 'partial', 'unreviewed']),
    abilities: z.array(abilitySchema),
  })).min(1),
  printings: z.array(z.object({ id, product: z.string().min(1), releaseDate: date.nullable(), url,
    collectorNumber: z.string().min(1).optional(),
  })),
});
export type Card = z.infer<typeof cardSchema>;
export type Status = typeof statuses[number];

const eventSchema = z.object({
  id, name: z.string().min(1), date, format: formatSchema,
  scope: z.enum(['top_cut', 'all_participants', 'participants_sample']),
  zone: z.enum(['main', 'all']),
  sampleLabel: z.string().min(1),
  deckCount: z.number().int().positive(),
  publishedDeckCount: z.number().int().positive().optional(),
  sourceId: id,
  adoption: z.array(z.object({ cardId: id, decks: count, copies: count })),
});
export type Event = z.infer<typeof eventSchema>;
export type Scope = Event['scope'];
export type Zone = Event['zone'];
export const scopeLabels: Record<Scope, string> = {
  top_cut: '大会上位デッキ', all_participants: '全参加者', participants_sample: '参加者の確認済み分',
};

export const databaseSchema = z.object({
  snapshotDate: date,
  sources: z.array(sourceSchema),
  cards: z.array(cardSchema),
  events: z.array(eventSchema),
  products: z.array(z.object({ id, block: z.enum(blocks), releaseDate: date, sourceId: id })).default([]),
  combinationRestrictions: z.array(z.object({
    id,
    cardIds: z.tuple([id, id]),
    kind: z.enum(['deck', 'superdimensional']),
    effectiveOn: date,
    endedOn: date.nullable(),
    sourceIds: z.array(id).min(1),
  })).default([]),
}).superRefine((data, ctx) => {
  function check(condition: boolean, path: (string | number)[], message: string) {
    if (!condition) ctx.addIssue({ code: 'custom', path, message });
  }
  function unique(ids: string[], path: (string | number)[]) {
    check(new Set(ids).size === ids.length, path, 'ID が重複しています。');
  }

  const sourceIds = new Set(data.sources.map(source => source.id));
  const cardIds = new Set(data.cards.map(card => card.id));
  unique(data.sources.map(source => source.id), ['sources']);
  unique(data.cards.map(card => card.id), ['cards']);
  unique(data.events.map(event => event.id), ['events']);
  unique(data.cards.flatMap(card => card.printings.map(print => print.id)), ['cards', 'printings']);
  unique(data.combinationRestrictions.map(rule => rule.id), ['combinationRestrictions']);
  unique(data.products.map(product => product.id), ['products']);

  for (const [i, product] of data.products.entries()) {
    check(sourceIds.has(product.sourceId), ['products', i, 'sourceId'], '未登録の商品出典です。');
    check(product.releaseDate <= data.snapshotDate, ['products', i, 'releaseDate'], '未発売の商品です。');
  }

  for (const [i, rule] of data.combinationRestrictions.entries()) {
    const path = ['combinationRestrictions', i];
    unique(rule.cardIds, [...path, 'cardIds']);
    check(rule.cardIds.every(cardId => cardIds.has(cardId)), path, 'コンビ規制のカードが存在しません。');
    check(rule.sourceIds.every(sourceId => sourceIds.has(sourceId)), path, 'コンビ規制の出典が存在しません。');
    check(rule.effectiveOn <= data.snapshotDate && (!rule.endedOn || rule.endedOn > rule.effectiveOn),
      path, 'コンビ規制の期間が不正です。');
  }

  for (const [i, card] of data.cards.entries()) {
    const path = ['cards', i];
    unique(card.faces.map(face => face.id), [...path, 'faces']);
    for (const [j, face] of card.faces.entries()) {
      unique(face.abilities.map(ability => ability.id), [...path, 'faces', j, 'abilities']);
      check(face.abilityCoverage !== 'unreviewed' || face.abilities.length === 0, [...path, 'faces', j], '未確認の面に能力が登録されています。');
    }
    check(card.layout !== 'twinpact' || card.faces.length === 2, [...path, 'faces'], 'ツインパクトには2面が必要です。');
    check(card.layout !== 'single' || card.faces.length === 1, [...path, 'faces'], '単面カードには1面が必要です。');
    for (const sourceId of [...card.sourceIds, ...card.regulation.history.map(item => item.sourceId)]) {
      check(sourceIds.has(sourceId), path, '存在しない出典が指定されています。');
    }
    for (const print of card.printings) {
      check(!card.firstReleased || !print.releaseDate || card.firstReleased <= print.releaseDate,
        [...path, 'printings'], '収録日が初出日より前になっています。');
    }
  }

  for (const [i, event] of data.events.entries()) {
    const path = ['events', i];
    check(sourceIds.has(event.sourceId), path, '存在しない大会出典が指定されています。');
    check(event.date <= data.snapshotDate, path, '大会日がデータ確認日より後になっています。');
    check(event.scope === 'participants_sample' ? (event.publishedDeckCount ?? 0) > event.deckCount
      : event.publishedDeckCount === undefined, path, '公開デッキ数と集計範囲の指定が一致しません。');
    unique(event.adoption.map(row => row.cardId), [...path, 'adoption']);
    for (const [j, row] of event.adoption.entries()) {
      check(cardIds.has(row.cardId), [...path, 'adoption', j], '存在しないカードが指定されています。');
      check(row.decks <= event.deckCount && row.copies >= row.decks && (row.decks > 0 || row.copies === 0),
        [...path, 'adoption', j], '採用デッキ数または枚数が分母と一致しません。');
    }
  }
});
