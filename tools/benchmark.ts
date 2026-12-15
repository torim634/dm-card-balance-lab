import { isDeepStrictEqual } from 'node:util';
import fixtures from '../tests/fixtures/ability-benchmark.json';
import { classifyAbility } from '../src/classifier';
import { abilitySchema } from '../src/model';

let correct = 0;
let classified = 0;
let correctClassified = 0;
const mismatches: number[] = [];

for (const [i, fixture] of fixtures.entries()) {
  const [text, expected] = fixture as [string, (string | number | null)[] | null];
  const result = abilitySchema.parse(classifyAbility('benchmark-' + (i + 1), text));
  const effect = result.effects[0];
  const got = effect ? [effect.kind, effect.quantity?.min, effect.quantity?.max, effect.target, effect.restriction,
    result.timing, result.optionality] : null;
  if (effect) classified++;
  if (isDeepStrictEqual(got, expected) && result.rawText === text && result.effects.length === (effect ? 1 : 0)
    && [result.condition, result.additionalCost, result.frequency, result.duration].every(value => value === null)) {
    correct++;
    if (effect) correctClassified++;
  } else mismatches.push(i + 1);
}

console.log(JSON.stringify({ examples: fixtures.length, classified, correctClassified, correct, mismatches }, null, 2));
if (mismatches.length) process.exitCode = 1;
