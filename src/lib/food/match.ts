import type { FoodAdditive, MatchedIngredient } from '../../types';
import {
  canonicalENumber,
  eNumberAliases,
  normalizeText,
  normalizeWithENumbers,
  splitIngredientList,
} from '../normalize';
import { matchAdditives, type AdditiveIndex, type FoodIngredientIndex } from '../../database/coverage';
import { foodCoverageReference, matchFoodIngredient } from '../../database/food-coverage';

function buildAliases(additive: FoodAdditive): string[] {
  const aliases = new Set<string>();
  for (const alias of eNumberAliases(additive.e_number)) aliases.add(alias);
  for (const synonym of additive.synonyms_en) {
    const normalized = normalizeText(synonym);
    if (normalized.length >= 3) aliases.add(normalized);
    for (const e of eNumberAliases(synonym)) aliases.add(e);
  }
  for (const synonym of additive.synonyms_ar) {
    const normalized = normalizeText(synonym);
    if (normalized.length >= 3) aliases.add(normalized);
  }
  const name = normalizeText(additive.name_en);
  if (name.length >= 3) aliases.add(name);
  const nameAr = normalizeText(additive.name_ar);
  if (nameAr.length >= 3) aliases.add(nameAr);
  return [...aliases];
}

export interface FoodMatchResult {
  additives: MatchedIngredient[];
  knownIngredients: MatchedIngredient[];
  unknownIngredients: string[];
  tokens: Array<{ raw: string; concentration: number | null }>;
}

export function matchFoodAdditives(
  ingredientsText: string,
  additives: FoodAdditive[],
  coverage?: AdditiveIndex,
  foodIngredients?: FoodIngredientIndex,
): FoodMatchResult {
  const tokens = splitIngredientList(ingredientsText);
  const normText = ` ${normalizeWithENumbers(ingredientsText)} `;
  const matched = new Map<string, MatchedIngredient>();
  const matchedTokenKeys = new Set<string>();
  const curatedKeys = new Set<string>();

  for (const additive of additives) {
    const aliases = buildAliases(additive);
    for (const alias of eNumberAliases(additive.e_number)) curatedKeys.add(alias);
    for (const alias of aliases) {
      if (/^e\d{3,4}[a-z]*$/.test(alias)) curatedKeys.add(alias);
    }
    let hit = false;

    for (const alias of aliases) {
      if (/^e\d{3}[a-z]?$/.test(alias)) {
        if (normText.includes(` ${alias} `)) {
          hit = true;
          break;
        }
      } else if (normText.includes(` ${alias} `)) {
        hit = true;
        break;
      }
    }

    if (!hit) continue;

    const matchingToken = tokens.find((token) => {
      const tokenNorm = ` ${normalizeWithENumbers(token.raw)} `;
      return aliases.some((alias) =>
        /^e\d{3}[a-z]?$/.test(alias) ? tokenNorm.includes(` ${alias} `) : tokenNorm.includes(` ${alias} `),
      );
    });

    const raw = matchingToken?.raw ?? additive.name_en;
    const key = `${additive.id}:${normalizeText(raw)}`;
    if (matched.has(key)) continue;

    matched.set(key, {
      raw,
      normalized: normalizeText(raw),
      matched: true,
      entry: additive,
      suggestions: [],
      position: matchingToken ? tokens.indexOf(matchingToken) : 0,
      concentration_percent: matchingToken?.concentration ?? null,
    });
    if (matchingToken) matchedTokenKeys.add(normalizeText(matchingToken.raw));
  }

  // Coverage only fills the gaps left by the curated records. It identifies an
  // additive and its class; it never supplies an ADI or a regulatory verdict.
  if (coverage) {
    const { matches, matchedTokens } = matchAdditives(ingredientsText, coverage);
    const seen = new Set<string>();
    for (const match of matches) {
      if (curatedKeys.has(match.entry.key) || seen.has(match.entry.key)) continue;
      seen.add(match.entry.key);
      matched.set(`index:${match.entry.key}`, {
        raw: match.raw,
        normalized: normalizeText(match.raw),
        matched: true,
        reference: match.entry,
        suggestions: [],
        position: match.position,
        concentration_percent: match.concentration_percent,
      });
    }
    for (const token of matchedTokens) matchedTokenKeys.add(token);
  }

  // Known food ingredients come from the Open Food Facts taxonomy. They fill
  // the remaining gaps so the reader sees which names are recognised, but they
  // never become additives and never carry a safety verdict.
  const knownIngredients: MatchedIngredient[] = [];
  if (foodIngredients) {
    tokens.forEach((token, index) => {
      const key = normalizeText(token.raw);
      if (matchedTokenKeys.has(key)) return;
      const entry = matchFoodIngredient(token.raw, foodIngredients);
      if (!entry) return;
      knownIngredients.push({
        raw: token.raw,
        normalized: key,
        matched: true,
        reference: foodCoverageReference(entry),
        suggestions: [],
        position: index,
        concentration_percent: token.concentration,
      });
      matchedTokenKeys.add(key);
    });
  }

  const unknownIngredients = tokens
    .filter((token) => !matchedTokenKeys.has(normalizeText(token.raw)))
    .map((token) => token.raw)
    .filter((raw, index, all) => all.indexOf(raw) === index);

  return {
    additives: [...matched.values()].sort((a, b) => a.position - b.position),
    knownIngredients,
    unknownIngredients,
    tokens,
  };
}
