import ingredientsUrl from './generated/ingredients-index.json?url';
import additivesUrl from './generated/additives-index.json?url';
import foodIngredientsUrl from './generated/food-ingredients-index.json?url';
import {
  buildCoverageIndexes,
  type CoverageIndexes,
  type RawAdditiveIndex,
  type RawFoodIngredientIndex,
  type RawIngredientIndex,
} from './coverage';

/**
 * Loads the coverage index as an emitted asset rather than a JSON import.
 * Bundling a 3 MB literal would slow the type check and the first paint; the
 * index is fetched once, cached in memory, and precached by the service worker.
 */

let promise: Promise<CoverageIndexes> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`تعذّر تحميل فهرس قاعدة المعرفة (${response.status})`);
  return (await response.json()) as T;
}

export function loadCoverageIndexes(): Promise<CoverageIndexes> {
  promise ??= Promise.all([
    fetchJson<RawIngredientIndex>(ingredientsUrl),
    fetchJson<RawAdditiveIndex>(additivesUrl),
    fetchJson<RawFoodIngredientIndex>(foodIngredientsUrl),
  ]).then(([ingredients, additives, foodIngredients]) =>
    buildCoverageIndexes(ingredients, additives, foodIngredients),
  );
  return promise;
}
