import { ValidationError } from './errors.js';
import { CORPORATE_FORM_DICTIONARY, LEGACY_KANJI_MAP, type CorporateFormEntry } from './companyNameData.js';

export { ValidationError };

const DICTIONARY_LIMITATION_NOTE =
  '法人格表記の辞書、旧字体・異体字の対応表は主要なものに限定しており、日本のすべての法人格・異体字を網羅しているわけではありません。辞書にない表記は認識されず、本体名にそのまま残ります。';

const COMPARISON_METHOD_NOTE =
  '本ツールは文字列の表記正規化に基づく機械的な比較のみを行います。英語表記・略称・通称・読み仮名など、文字列として離れた別表記が同一法人を指すかどうかの意味的な判断はできません。';

function toHalfWidth(input: string): string {
  return input.normalize('NFKC');
}

function applyLegacyKanjiMap(input: string): string {
  let result = '';
  for (const char of input) {
    result += LEGACY_KANJI_MAP[char] ?? char;
  }
  return result;
}

// 辞書エントリを、alias文字列が長い順にフラット化(部分一致の誤爆を避けるため)
interface FlatAlias {
  alias: string;
  entry: CorporateFormEntry;
}

const FLAT_ALIASES: FlatAlias[] = CORPORATE_FORM_DICTIONARY.flatMap((entry) =>
  entry.aliases.map((alias) => ({ alias, entry })),
).sort((a, b) => b.alias.length - a.alias.length);

export type CorporateFormPosition = 'prefix' | 'suffix' | 'none';

export interface CorporateFormInfo {
  label: string;
  position: CorporateFormPosition;
}

export interface NormalizeCompanyNameResult {
  input: string;
  normalized: string;
  corporateForm: CorporateFormInfo | null;
  bodyName: string;
  notes: string[];
}

function detectCorporateForm(name: string): { info: CorporateFormInfo; bodyName: string } | null {
  const trimmed = name.trim();

  for (const { alias, entry } of FLAT_ALIASES) {
    if (trimmed.startsWith(alias) && entry.allowPrefix) {
      const rest = trimmed.slice(alias.length).trim();
      if (rest.length > 0) {
        return { info: { label: entry.canonical, position: 'prefix' }, bodyName: rest };
      }
    }
  }

  for (const { alias, entry } of FLAT_ALIASES) {
    if (trimmed.endsWith(alias) && entry.allowSuffix) {
      const rest = trimmed.slice(0, trimmed.length - alias.length).trim();
      if (rest.length > 0) {
        return { info: { label: entry.canonical, position: 'suffix' }, bodyName: rest };
      }
    }
  }

  return null;
}

export function normalizeCompanyName(rawInput: string): NormalizeCompanyNameResult {
  if (typeof rawInput !== 'string' || rawInput.trim().length === 0) {
    throw new ValidationError('法人名が空です。');
  }

  const halfWidth = toHalfWidth(rawInput).trim();
  const unified = applyLegacyKanjiMap(halfWidth).replace(/\s+/g, ' ').trim();

  const detected = detectCorporateForm(unified);

  const result: NormalizeCompanyNameResult = {
    input: rawInput,
    normalized: unified,
    corporateForm: detected ? detected.info : null,
    bodyName: detected ? detected.bodyName : unified,
    notes: [DICTIONARY_LIMITATION_NOTE],
  };
  return result;
}

// ---------------------------------------------------------------------------
// generate_matching_key
// ---------------------------------------------------------------------------

export interface MatchingKeyResult {
  input: string;
  matchingKey: string;
  bodyName: string;
  corporateForm: CorporateFormInfo | null;
}

export function generateMatchingKey(rawInput: string): MatchingKeyResult {
  const normalized = normalizeCompanyName(rawInput);
  const matchingKey = normalized.bodyName.replace(/[\s　]+/g, '').toUpperCase();
  return {
    input: rawInput,
    matchingKey,
    bodyName: normalized.bodyName,
    corporateForm: normalized.corporateForm,
  };
}

// ---------------------------------------------------------------------------
// compare_company_names
// ---------------------------------------------------------------------------

export type CompareVerdict = 'likely_same' | 'likely_different' | 'unknown';

export interface CompareCompanyNamesResult {
  nameA: string;
  nameB: string;
  verdict: CompareVerdict;
  confidence: 'high' | 'medium' | 'low' | 'none';
  reasons: string[];
  notes: string[];
}

const COMPARE_NOTES = [DICTIONARY_LIMITATION_NOTE, COMPARISON_METHOD_NOTE];

export function compareCompanyNames(nameA: string, nameB: string): CompareCompanyNamesResult {
  const a = generateMatchingKey(nameA);
  const b = generateMatchingKey(nameB);

  if (a.matchingKey.length === 0 || b.matchingKey.length === 0) {
    return {
      nameA,
      nameB,
      verdict: 'unknown',
      confidence: 'none',
      reasons: ['法人格を除いた本体名が空になったため、比較できません。'],
      notes: COMPARE_NOTES,
    };
  }

  if (a.matchingKey === b.matchingKey) {
    const sameForm =
      (a.corporateForm === null && b.corporateForm === null) ||
      (a.corporateForm !== null && b.corporateForm !== null && a.corporateForm.label === b.corporateForm.label);

    if (sameForm) {
      return {
        nameA,
        nameB,
        verdict: 'likely_same',
        confidence: 'high',
        reasons: ['本体名・法人格表記のいずれも一致しました。'],
        notes: COMPARE_NOTES,
      };
    }

    return {
      nameA,
      nameB,
      verdict: 'likely_same',
      confidence: 'medium',
      reasons: ['本体名は一致しますが、法人格表記が異なります(辞書上で異なる法人格として認識されました)。'],
      notes: COMPARE_NOTES,
    };
  }

  const longer = a.matchingKey.length >= b.matchingKey.length ? a.matchingKey : b.matchingKey;
  const shorter = a.matchingKey.length >= b.matchingKey.length ? b.matchingKey : a.matchingKey;

  if (longer.includes(shorter)) {
    return {
      nameA,
      nameB,
      verdict: 'unknown',
      confidence: 'low',
      reasons: ['一方の本体名がもう一方に部分的に含まれていますが、表記ゆれの範囲か別の法人かを機械的に断定できません。'],
      notes: COMPARE_NOTES,
    };
  }

  return {
    nameA,
    nameB,
    verdict: 'likely_different',
    confidence: 'high',
    reasons: ['本体名に共通する部分が見つからず、明らかに異なる文字列です。'],
    notes: COMPARE_NOTES,
  };
}
