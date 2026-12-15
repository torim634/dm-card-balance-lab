import { productById } from './database';
import { blocks, type Block, type Card } from './model';

export function printingBlock(printing: Card['printings'][number]) {
  return productById.get(printing.id.split('-', 1)[0])?.block;
}

export function cardBlocks(card: Card) {
  const printings = card.printings.flatMap(printing => {
    const block = printingBlock(printing);
    return block ? [{ block, date: printing.releaseDate }] : [];
  });
  const debutBlocks = new Set(printings.filter(printing => card.firstReleased && printing.date === card.firstReleased)
    .map(printing => printing.block));
  return {
    releases: new Set(printings.map(printing => printing.block)),
    debut: debutBlocks.size === 1 ? debutBlocks.values().next().value : undefined,
  };
}

export function summarizeBlocks(cards: Card[]) {
  const counts = new Map<Block, { releases: number; debuts: number }>(
    blocks.map(block => [block, { releases: 0, debuts: 0 }]),
  );
  for (const card of cards) {
    const { releases, debut } = cardBlocks(card);
    for (const block of releases) counts.get(block)!.releases++;
    if (debut) counts.get(debut)!.debuts++;
  }
  return counts;
}
