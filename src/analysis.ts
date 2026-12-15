import { cardBlocks } from './blocks';
import type { Block, Card, Event, Format, Scope, Zone } from './model';
import { effectLabels } from './model';

export function normalize(value: string) {
  return value.normalize('NFKC').toLocaleLowerCase('ja').replace(/[\s’'‐‑−ー]/g, match => {
    if (match === 'ー') return match;
    if ('’\''.includes(match)) return "'";
    return /\s/.test(match) ? '' : '-';
  });
}

export function isRecentPromo(number: string | undefined) {
  const promo = number?.match(/^P\d+[A-Z]?\/Y(\d+)$/i);
  return promo ? Number(promo[1]) >= 24 : false;
}

export function rollingStart(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  const month = day.getUTCMonth();
  day.setUTCFullYear(day.getUTCFullYear() - 3);
  if (day.getUTCMonth() !== month) day.setUTCDate(0);
  return day.toISOString().slice(0, 10);
}

export function summarizeUsage(events: Event[], format: Format, start: string, end: string, scope: Scope = 'top_cut', zone: Zone = 'main') {
  const sample = events.filter(event => event.format === format && event.scope === scope && event.zone === zone
    && event.date >= start && event.date <= end);
  const totals = new Map<string, { cardId: string; decks: number; copies: number; denominator: number }>();
  for (const event of sample) {
    for (const row of event.adoption) {
      const current = totals.get(row.cardId) ?? { cardId: row.cardId, decks: 0, copies: 0, denominator: 0 };
      current.decks += row.decks;
      current.copies += row.copies;
      current.denominator += event.deckCount;
      totals.set(row.cardId, current);
    }
  }
  const records = [...totals.values()]
    .map(row => ({ ...row, rate: row.decks / row.denominator }))
    .sort((a, b) => b.rate - a.rate || b.decks - a.decks || b.copies - a.copies || a.cardId.localeCompare(b.cardId));
  return { records, sample, deckCount: sample.reduce((total, event) => total + event.deckCount, 0) };
}

export interface Filters {
  search: string;
  cost: string;
  civilization: string;
  type: string;
  year: string;
  block: Block | '';
  blockDebut: boolean;
  recentPromo: boolean;
  regulation: string;
  seen: boolean;
}
export const emptyFilters: Filters = {
  search: '', cost: '', civilization: '', type: '', year: '', block: '', blockDebut: false, recentPromo: false, regulation: '', seen: false,
};

export function filterCards(cards: Card[], filters: Filters, seen: Set<string>, combinationCards?: Set<string>) {
  const query = normalize(filters.search);
  return cards.filter(card => {
    if (filters.recentPromo && !card.printings.some(printing => isRecentPromo(printing.collectorNumber))) return false;
    if (filters.block) {
      const { releases, debut } = cardBlocks(card);
      if (filters.blockDebut ? debut !== filters.block : !releases.has(filters.block)) return false;
    }
    const names = [card.name, ...card.searchNames, ...card.faces.map(face => face.name)];
    const matches = !query || names.some(name => normalize(name).includes(query))
      || card.printings.some(printing => printing.collectorNumber && normalize(printing.collectorNumber).includes(query));
    const matchFace = card.faces.some(face =>
      (!filters.cost || (filters.cost === 'unknown' ? face.cost === null : face.cost === Number(filters.cost))) &&
      (!filters.civilization || face.civilizations?.some(civ => civ === filters.civilization)) &&
      (!filters.type || (filters.type === 'unknown' ? face.type === null : face.type === filters.type)));
    const restricted = card.regulation.current === 'hall' || card.regulation.current === 'premium';
    const combination = combinationCards?.has(card.id) ?? false;
    return matches && matchFace &&
      (!filters.year || (filters.year === 'unknown' ? card.firstReleased === null : card.firstReleased?.slice(0, 4) === filters.year)) &&
      (!filters.seen || seen.has(card.id)) &&
      (!filters.regulation ||
        (filters.regulation === 'restricted' && (restricted || combination)) ||
        (filters.regulation === 'combo' && combination) ||
        (filters.regulation === 'history' && card.regulation.history.length > 0) ||
        (filters.regulation === 'unknown' && card.regulation.current === null && !combination) ||
        (filters.regulation === card.regulation.current && !(filters.regulation === 'unrestricted' && combination)));
  });
}

export function cardDistributions(cards: Card[]) {
  const costs = new Map<number, number>();
  const effects = new Map<keyof typeof effectLabels, number>();
  let classified = 0;
  let unclassified = 0;
  let unknownCosts = 0;
  let completeFaces = 0;
  let totalFaces = 0;

  for (const card of cards) {
    const cardEffects = new Set<keyof typeof effectLabels>();
    for (const face of card.faces) {
      totalFaces++;
      if (face.abilityCoverage === 'complete') completeFaces++;
      if (face.cost === null) unknownCosts++;
      else costs.set(face.cost, (costs.get(face.cost) ?? 0) + 1);
      for (const ability of face.abilities) {
        if (ability.review === 'unclassified') {
          unclassified++;
          continue;
        }
        classified++;
        ability.effects.forEach(effect => cardEffects.add(effect.kind));
      }
    }
    cardEffects.forEach(kind => effects.set(kind, (effects.get(kind) ?? 0) + 1));
  }
  const bins = [...costs].sort(([a], [b]) => a - b);
  const categories = [...effects].sort((a, b) => b[1] - a[1] || effectLabels[a[0]].localeCompare(effectLabels[b[0]], 'ja'));
  return { bins, categories, classified, unclassified, unknownCosts, completeFaces, totalFaces };
}
