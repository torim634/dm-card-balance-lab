import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { classifyAbility } from '../src/classifier';

const path = process.argv[2];
if (!path) {
  console.error('使い方 npm run classify -- <能力文字列のJSON配列>');
  process.exitCode = 1;
} else {
  try {
    const lines = z.array(z.string().trim().min(1)).parse(JSON.parse(await readFile(path, 'utf8')));
    process.stdout.write(JSON.stringify(lines.map((line, index) => classifyAbility('ability-' + (index + 1), line)), null, 2) + '\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
