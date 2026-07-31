import { ValidationError } from './errors.js';
import { CORPORATE_FORM_DICTIONARY, LEGACY_KANJI_MAP, type CorporateFormEntry } from './companyNameData.js';

export { ValidationError };

const DICTIONARY_LIMITATION_NOTE =
  '法人格表記の辞書、旧字体・異体字の対応表は主要なものに限定しており、日本のすべての法人格・異体字を網羅しているわけではありません。辞書にない表記は認識されず、本体名にそのまま残ります。';

const COMPARISON_METHOD_NOTE =
  '本ツールは表記ゆれの正規化による文字列比較のみを行い、略称・英語名・通称が同一法人を指すかの判断はできません。確実な同一性判定には法人番号での突合が必要です。';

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

/**
 * "likely_different"(積極的に別法人と言える)は採用しない。
 *
 * 本ツールは表記正規化に基づく文字列比較のみを行うため、2つの本体名が
 * 文字列として重ならないことは「別法人である証拠」にはならない
 * (例: 「日本電気株式会社」と「NEC」は同一法人だが本体名の文字列は
 * 一切重ならない。略称・英語表記・通称・旧社名の可能性を機械的に
 * 排除できないため)。
 *
 * "積極的に別法人と言える"ためには、辞書外の略称・英語名・通称ではないと
 * 確認できる手段(法人番号での突合等)が必要であり、文字列比較だけでは
 * 原理的に判定できない。このため確信を持てない場合は必ず"unknown"を返す。
 */
export type CompareVerdict = 'likely_same' | 'unknown';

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
      reasons: [
        '一方の本体名がもう一方に部分的に含まれています。表記ゆれ・支店名等の付加・別法人のいずれの可能性もあり、機械的には断定できません。',
      ],
      notes: COMPARE_NOTES,
    };
  }

  return {
    nameA,
    nameB,
    verdict: 'unknown',
    confidence: 'none',
    reasons: [
      '本体名の文字列に共通する部分が見つかりませんでした。ただし文字列が一致しないことは、別法人である証拠にはなりません。' +
        '略称(例: 「日本電気株式会社」と「NEC」)・英語表記・通称・旧社名など、本ツールの辞書ではカバーできない別表記である可能性があり、' +
        '文字列比較だけでは同一法人か別法人かを判定できません。',
    ],
    notes: COMPARE_NOTES,
  };
}
