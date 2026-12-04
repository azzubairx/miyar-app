import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { EvaluationResult } from '../../types';
import type { ProductRecord } from './types';

/**
 * Local product and evaluation store.
 *
 * The app never reads the PostgreSQL knowledge base at runtime. This database
 * only keeps products the user scanned, so the result screen and history work
 * offline. Entries expire after 30 days and the newest 500 are kept.
 */
export const PRODUCT_TTL_DAYS = 30;
export const MAX_STORED_PRODUCTS = 500;

export interface StoredEvaluation {
  id: string;
  gtin: string;
  created_at: string;
  result: EvaluationResult;
}

interface MiyarProductsDB extends DBSchema {
  products: {
    key: string;
    value: ProductRecord;
    indexes: { fetchedAt: string };
  };
  evaluations: {
    key: string;
    value: StoredEvaluation;
    indexes: { gtin: string };
  };
  settings: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'miyar-products';
const DB_VERSION = 1;
const LAST_RECORD_KEY = 'miyar.lastProduct.v1';
const EXTERNAL_KEY = 'externalLookup';
const ONBOARDING_KEY = 'miyar.onboarded.v1';

let dbPromise: Promise<IDBPDatabase<MiyarProductsDB>> | null = null;

function getDb(): Promise<IDBPDatabase<MiyarProductsDB>> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<MiyarProductsDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', { keyPath: 'gtin' });
          store.createIndex('fetchedAt', 'fetchedAt');
        }
        if (!db.objectStoreNames.contains('evaluations')) {
          const store = db.createObjectStore('evaluations', { keyPath: 'id' });
          store.createIndex('gtin', 'gtin');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      },
    });
  }
  return dbPromise;
}

export function isFresh(record: ProductRecord, now = Date.now()): boolean {
  const fetched = Date.parse(record.fetchedAt);
  if (!Number.isFinite(fetched)) return false;
  return now - fetched < PRODUCT_TTL_DAYS * 24 * 60 * 60 * 1000;
}

export async function getProduct(gtin: string): Promise<ProductRecord | null> {
  const db = getDb();
  if (!db) return null;
  try {
    return (await (await db).get('products', gtin)) ?? null;
  } catch {
    return null;
  }
}

async function evictOldest(db: IDBPDatabase<MiyarProductsDB>): Promise<void> {
  const count = await db.count('products');
  if (count <= MAX_STORED_PRODUCTS) return;
  const keys = await db.getAllKeysFromIndex('products', 'fetchedAt');
  const excess = count - MAX_STORED_PRODUCTS;
  for (const key of keys.slice(0, excess)) {
    await db.delete('products', key);
  }
}

export async function putProduct(record: ProductRecord): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    const database = await db;
    await database.put('products', record);
    await evictOldest(database);
  } catch {
    /* Local caching must never block a scan result. */
  }
}

export async function deleteProduct(gtin: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await (await db).delete('products', gtin);
  } catch {
    /* ignore */
  }
}

export async function listProducts(limit = 50): Promise<ProductRecord[]> {
  const db = getDb();
  if (!db) return [];
  try {
    const all = await (await db).getAllFromIndex('products', 'fetchedAt');
    return all.reverse().slice(0, limit);
  } catch {
    return [];
  }
}

export async function putEvaluation(result: EvaluationResult, gtin: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await (await db).put('evaluations', {
      id: result.id,
      gtin,
      created_at: result.generated_at,
      result,
    });
  } catch {
    /* ignore */
  }
}

export async function getEvaluation(id: string): Promise<StoredEvaluation | null> {
  const db = getDb();
  if (!db) return null;
  try {
    return (await (await db).get('evaluations', id)) ?? null;
  } catch {
    return null;
  }
}

export async function getEvaluationForGtin(gtin: string): Promise<StoredEvaluation | null> {
  const db = getDb();
  if (!db) return null;
  try {
    const entries = await (await db).getAllFromIndex('evaluations', 'gtin', gtin);
    return entries.sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  } catch {
    return null;
  }
}

export async function clearProducts(): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    const database = await db;
    await database.clear('products');
    await database.clear('evaluations');
  } catch {
    /* ignore */
  }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = getDb();
  if (!db) return fallback;
  try {
    const value = await (await db).get('settings', key);
    return (value as T | undefined) ?? fallback;
  } catch {
    return fallback;
  }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await (await db).put('settings', value, key);
  } catch {
    /* ignore */
  }
}

export function isExternalLookupEnabled(): Promise<boolean> {
  return getSetting(EXTERNAL_KEY, true);
}

export function setExternalLookupEnabled(value: boolean): Promise<void> {
  return setSetting(EXTERNAL_KEY, value);
}

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === '1';
  } catch {
    return true;
  }
}

export function completeOnboarding(): void {
  try {
    localStorage.setItem(ONBOARDING_KEY, '1');
  } catch {
    /* ignore */
  }
}

export function saveLastRecord(record: ProductRecord): void {
  try {
    sessionStorage.setItem(LAST_RECORD_KEY, JSON.stringify(record));
  } catch {
    /* ignore */
  }
}

export function loadLastRecord(): ProductRecord | null {
  try {
    const raw = sessionStorage.getItem(LAST_RECORD_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ProductRecord;
  } catch {
    return null;
  }
}
