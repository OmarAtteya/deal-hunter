import { amazonAdapter } from './amazon.ts';
import { jumiaAdapter } from './jumia.ts';
import { noonAdapter } from './noon.ts';
import { createSchemaAdapter } from './schemaorg.ts';
import { STORES } from '../stores.ts';
import type { StoreAdapter } from './types.ts';

const dedicated: Record<string, StoreAdapter> = { amazon: amazonAdapter, jumia: jumiaAdapter, noon: noonAdapter };

/** code -> adapter for every store that has one (official or generic schema.org). */
export const adapters: Record<string, StoreAdapter> = Object.fromEntries(
  STORES.flatMap((s) => {
    if (s.adapter === 'official' && dedicated[s.code]) return [[s.code, dedicated[s.code]!]];
    if (s.adapter === 'schema') return [[s.code, createSchemaAdapter(s)]];
    return [];
  }),
);
