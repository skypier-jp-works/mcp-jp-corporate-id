import { ValidationError } from './errors.js';
import { CORPORATE_FORM_DICTIONARY, LEGACY_KANJI_MAP, type CorporateFormEntry } from './companyNameData.js';

export { ValidationError };

const DICTIONARY_LIMITATION_NOTE =
  '法人格表記の辞書、旧字体・異体字の対応表は主要なものに限定しており、日本のすべての法人格・異体字を網羅しているわけではありません。辞書にない表記は認識されず、本体名にそのまま残ります。';

const COMPARISON_METHOD_NOTE =
  '本ツールは表記ゆれの正規化による文字列比較のみを行い、略称・英語名・通称の意味的判断はできません。確実な同一性判定には法人番号での突合が必要です。';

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
 * "likely_different"(積極的に別法人と言える)を返す条件は、厳密に以下の場合に限定する:
 *
 *   2つの本体名が、長さ2文字以上の共通の接頭辞または接尾辞(「共通トークン」)を持ち、
 *   かつ、その共通トークンを除いた残りの部分(識別要素)が両方とも2文字以上あり、
 *   互いに異なる場合。
 *
 *   例: 「東京電力」と「東北電力」→ 共通トークン「電力」(接尾辞)、識別要素は
 *       「東京」と「東北」(いずれも2文字)。同じ業態・命名パターンを共有しつつ、
 *       地域名という明確な識別要素で分かれているため、別法人である可能性が高いと判断する。
 *
 * この条件を満たさない場合(共通部分が全く無い、共通部分はあるが短すぎる、
 * 一方がもう一方を部分的に含むだけ、等)は、"別法人である"という積極的な根拠が
 * 無いため、必ず"unknown"を返す。文字列が単に一致しない・重ならないというだけでは
 * likely_differentにはしない(例: 「日本電気株式会社」と「NEC」は同一法人だが
 * 本体名の文字列は一切重ならない。このケースはスコアリング以前の文字種ガードで
 * unknownになる。下記参照)。
 *
 * 【文字種ガード】スコアリング(一致度の判定)を行う前に、2つの本体名の文字種を確認する。
 * 一方がラテン文字のみで、もう一方が日本語(ひらがな・カタカナ・漢字)を含む場合、
 * その時点の文字列としての一致度比較は原理的に無意味(略称・英語表記の可能性を
 * 機械的に排除できない)であるため、比較を行わず直ちにunknownを返す。
 */
export type CompareVerdict = 'likely_same' | 'likely_different' | 'unknown';

interface CompareCompanyNamesBase {
  nameA: string;
  nameB: string;
  reasons: string[];
  notes: string[];
}

// confidenceの値域をverdictごとに型で縛り、「unknownなのにhigh」のような
// verdictとconfidenceの内部矛盾がコード上そもそも作れないようにする。
export type CompareCompanyNamesResult =
  | (CompareCompanyNamesBase & { verdict: 'likely_same'; confidence: 'high' | 'medium' })
  | (CompareCompanyNamesBase & { verdict: 'likely_different'; confidence: 'medium' })
  | (CompareCompanyNamesBase & { verdict: 'unknown'; confidence: 'low' | 'none' });

const COMPARE_NOTES = [DICTIONARY_LIMITATION_NOTE, COMPARISON_METHOD_NOTE];

const JAPANESE_CHAR_RE = /[぀-ゟ゠-ヿ一-鿯㐀-䶵々〆〤]/;
const LATIN_LETTER_RE = /[A-Za-z]/;

function hasJapaneseChar(s: string): boolean {
  return JAPANESE_CHAR_RE.test(s);
}

function isLatinOnly(s: string): boolean {
  return LATIN_LETTER_RE.test(s) && !hasJapaneseChar(s);
}

const MIN_COMMON_TOKEN_LENGTH = 2;
const MIN_DISTINGUISHING_LENGTH = 2;

function longestCommonPrefixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[i] === b[i]) i++;
  return i;
}

function longestCommonSuffixLength(a: string, b: string): number {
  const max = Math.min(a.length, b.length);
  let i = 0;
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

interface DistinguishedDifference {
  commonToken: string;
  remainderA: string;
  remainderB: string;
  position: 'prefix' | 'suffix';
}

/** likely_differentの条件(上記コメント参照)を満たすかを判定する。満たさなければnull。 */
function detectDistinguishedDifference(a: string, b: string): DistinguishedDifference | null {
  const suffixLen = longestCommonSuffixLength(a, b);
  if (suffixLen >= MIN_COMMON_TOKEN_LENGTH) {
    const remainderA = a.slice(0, a.length - suffixLen);
    const remainderB = b.slice(0, b.length - suffixLen);
    if (remainderA.length >= MIN_DISTINGUISHING_LENGTH && remainderB.length >= MIN_DISTINGUISHING_LENGTH) {
      return { commonToken: a.slice(a.length - suffixLen), remainderA, remainderB, position: 'suffix' };
    }
  }

  const prefixLen = longestCommonPrefixLength(a, b);
  if (prefixLen >= MIN_COMMON_TOKEN_LENGTH) {
    const remainderA = a.slice(prefixLen);
    const remainderB = b.slice(prefixLen);
    if (remainderA.length >= MIN_DISTINGUISHING_LENGTH && remainderB.length >= MIN_DISTINGUISHING_LENGTH) {
      return { commonToken: a.slice(0, prefixLen), remainderA, remainderB, position: 'prefix' };
    }
  }

  return null;
}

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

  // --- 文字種ガード(スコアリングより先に行う) ---
  const aLatinOnly = isLatinOnly(a.matchingKey);
  const bLatinOnly = isLatinOnly(b.matchingKey);
  const aHasJapanese = hasJapaneseChar(a.matchingKey);
  const bHasJapanese = hasJapaneseChar(b.matchingKey);
  const scriptMismatch = (aLatinOnly && bHasJapanese) || (bLatinOnly && aHasJapanese);

  if (scriptMismatch) {
    return {
      nameA,
      nameB,
      verdict: 'unknown',
      confidence: 'none',
      reasons: [
        '本体名の文字種が大きく異なります(一方はラテン文字のみ、もう一方は日本語(かな・漢字)を含みます)。' +
          'このような組み合わせでは文字列としての一致度比較自体が原理的に無意味なため、比較を行わずunknownとしています。' +
          '一方がもう一方の略称・英語表記である可能性があります(例: 「日本電気株式会社」と「NEC」)。',
      ],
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
        '一方の本体名がもう一方に部分的に含まれています。表記ゆれ・支店名等の付加・略称・別法人のいずれの可能性もあり、機械的には断定できません。',
      ],
      notes: COMPARE_NOTES,
    };
  }

  const distinguished = detectDistinguishedDifference(a.matchingKey, b.matchingKey);
  if (distinguished) {
    const positionLabel = distinguished.position === 'suffix' ? '接尾辞' : '接頭辞';
    return {
      nameA,
      nameB,
      verdict: 'likely_different',
      confidence: 'medium',
      reasons: [
        `共通の${positionLabel}「${distinguished.commonToken}」を持ちますが、識別要素が「${distinguished.remainderA}」と` +
          `「${distinguished.remainderB}」で明確に異なります。同じ命名パターンを共有しつつ別の識別要素で区別される、` +
          '別法人である可能性が高い名称の組み合わせです(例: 「東京電力」と「東北電力」)。' +
          'ただしこれも文字列上の推定であり、確実な判定ではありません。',
      ],
      notes: COMPARE_NOTES,
    };
  }

  return {
    nameA,
    nameB,
    verdict: 'unknown',
    confidence: 'low',
    reasons: [
      '本体名の文字列に共通する部分が見つかりませんでした。ただし文字列が一致しないことは、別法人である証拠にはなりません。' +
        '略称・英語表記・通称・旧社名など、本ツールの辞書ではカバーできない別表記である可能性があり、' +
        '文字列比較だけでは同一法人か別法人かを判定できません。',
    ],
    notes: COMPARE_NOTES,
  };
}
