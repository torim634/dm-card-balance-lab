import { z } from 'zod';
import { activeDraftFaces, decodeDraft, encodeDraft, readFixedNumber, type Draft } from './draft';
import { formats } from './model';

export const playtestStorageKey = 'dm-balance-lab-playtests-v1';
export const results = ['win', 'loss', 'draw'] as const;
export const resultLabels = { win: '勝ち', loss: '負け', draw: '引き分け' };

const setupSchema = z.strictObject({
  format: z.enum(formats),
  deck: z.string().trim().min(1).max(120),
  opponent: z.string().trim().min(1).max(120),
  control: z.string().trim().min(1).max(120),
  copies: z.number().int().min(1).max(40),
  initiative: z.enum(['first', 'second']),
});
export type PlaytestSetup = z.input<typeof setupSchema>;

const attemptSchema = z.strictObject({
  id: z.uuid(),
  recordedAt: z.iso.datetime(),
  revision: z.string().refine(source => decodeDraft(source) !== null),
  setup: setupSchema,
  customResult: z.enum(results),
  controlResult: z.enum(results),
});
export type PlaytestAttempt = z.infer<typeof attemptSchema>;
const recordsSchema = z.strictObject({ version: z.literal(1), attempts: z.array(attemptSchema) });

export function draftRevision(draft: Draft) {
  return activeDraftFaces(draft).every(face => face.name.trim() && face.type.trim() && readFixedNumber(face.cost) !== null)
    ? encodeDraft(draft) : null;
}

export function createAttempt(revision: string, setup: PlaytestSetup, customResult: string, controlResult: string) {
  return attemptSchema.safeParse({ revision, setup, customResult, controlResult,
    id: crypto.randomUUID(), recordedAt: new Date().toISOString() });
}

export function decodePlaytests(serialized: string): PlaytestAttempt[] {
  const { attempts } = recordsSchema.parse(JSON.parse(serialized));
  return combinePlaytests([], attempts);
}

export function encodePlaytests(attempts: PlaytestAttempt[]) {
  return JSON.stringify({ version: 1, attempts }, null, 2);
}

export function combinePlaytests(current: PlaytestAttempt[], additional: PlaytestAttempt[]) {
  const byId = new Map(current.map(attempt => [attempt.id, attempt]));
  for (const attempt of additional) {
    const previous = byId.get(attempt.id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(attempt)) throw new Error('Conflicting playtest record');
    byId.set(attempt.id, attempt);
  }
  return [...byId.values()].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
}

const resultOrder = { win: 2, draw: 1, loss: 0 };

export function summarizePlaytests(attempts: PlaytestAttempt[], setup: PlaytestSetup) {
  const conditions = setupSchema.safeParse(setup);
  if (!conditions.success) return [];
  const grouped = new Map<string, { revision: string; last: string; count: number; customWins: number;
    controlWins: number; customBetter: number; controlBetter: number; records: PlaytestAttempt[] }>();
  for (const attempt of attempts) {
    if (Object.entries(conditions.data).some(([key, value]) => attempt.setup[key as keyof PlaytestSetup] !== value)) continue;
    const row = grouped.get(attempt.revision) ?? {
      revision: attempt.revision, last: attempt.recordedAt, count: 0, customWins: 0,
      controlWins: 0, customBetter: 0, controlBetter: 0, records: [],
    };
    row.records.push(attempt);
    row.count++;
    if (attempt.customResult === 'win') row.customWins++;
    if (attempt.controlResult === 'win') row.controlWins++;
    if (resultOrder[attempt.customResult] > resultOrder[attempt.controlResult]) row.customBetter++;
    if (resultOrder[attempt.customResult] < resultOrder[attempt.controlResult]) row.controlBetter++;
    if (attempt.recordedAt > row.last) row.last = attempt.recordedAt;
    grouped.set(attempt.revision, row);
  }
  return [...grouped.values()].sort((a, b) => b.last.localeCompare(a.last));
}
