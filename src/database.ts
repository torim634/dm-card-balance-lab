import cards from './data/cards.json';
import events from './data/events.json';
import products from './data/products.json';
import sources from './data/sources.json';
import { databaseSchema } from './model';

export const database = databaseSchema.parse({ ...sources, cards, events, products });
export const cardById = new Map(database.cards.map(card => [card.id, card]));
export const sourceById = new Map(database.sources.map(source => [source.id, source]));
export const productById = new Map(database.products.map(product => [product.id, product]));
export const activeCombinationCards = new Set(database.combinationRestrictions
  .filter(rule => !rule.endedOn || rule.endedOn > database.snapshotDate).flatMap(rule => rule.cardIds));
