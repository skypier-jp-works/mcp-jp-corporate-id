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
//
// このツールは「判定結果(verdict/confidence)」と「理由文(reasons)」を、
// 手書きの固定文で個別に用意するのではなく、両方とも同じ1つの構造化データ
// (CompareEvidence)から導出する。判定ロジックを変更すれば理由文も自動的に
// 追従するようにするための構成であり、「confidenceは断定的なのにnotesでは
// 判断できないと書いている」といった内部矛盾を構造的に起こせないようにする
// ことが狙い(要件4)。
//
// 処理の流れ:
//   1. generateMatchingKey で両方を正規化する
//   2. buildEvidence で構造化された根拠(CompareEvidence)を1つ作る
//   3. decide が根拠だけからverdict/confidenceを機械的に決定する
//   4. explain が同じ根拠だけから理由文(reasons)を機械生成する
//
// confidenceは"medium"と"low"の2値のみ("high"は廃止)。2006年の会社法施行に
// より類似商号規制が撤廃され、本店所在地が異なれば同一商号の別法人が登記
// できるため、商号(名称)の一致のみを根拠とする限り、原理的に"high"(強い
// 確信)を主張することはできない(要件2)。

export type CompareVerdict = 'likely_same' | 'likely_different' | 'unknown';
export type CompareConfidence = 'medium' | 'low';

/** 本体名同士の一致状態 */
export type BodyMatch = 'exact' | 'partial' | 'none';

export interface DistinguishingElement {
  /** 両者に共通していた部分(トークン) */
  commonToken: string;
  /** nameA側の識別要素(共通トークンを除いた残り) */
  a: string;
  /** nameB側の識別要素(共通トークンを除いた残り) */
  b: string;
  /** 共通トークンが接頭辞・接尾辞のどちらだったか */
  position: 'prefix' | 'suffix';
}

/**
 * verdict/confidence/reasonsのすべてが導出される、構造化された判定根拠。
 * 応答にもそのまま含める(判定の追跡・監査ができるようにするため)。
 */
export interface CompareEvidence {
  /** 本体名の文字種が大きく異なり、比較自体が無意味と判断したか */
  scriptMismatch: boolean;
  /** 本体名の一致状態 */
  bodyMatch: BodyMatch;
  /** 実際に共通していた部分(完全一致なら本体名そのもの、無関係ならなし) */
  commonTokens: string[];
  /** 法人格ラベル(株式会社/合同会社等)が一致するか。比較対象外の場合はnull */
  labelMatch: boolean | null;
  /** 法人格表記の位置(前株/後株)が一致するか。比較対象外の場合はnull */
  positionMatch: boolean | null;
  /** likely_differentの根拠となる、共通トークン+識別要素の組。該当なければnull */
  distinguishing: DistinguishingElement | null;
}

interface CompareCompanyNamesBase {
  nameA: string;
  nameB: string;
  reasons: string[];
  notes: string[];
  evidence: CompareEvidence;
}

// confidenceの値域をverdictごとに型で縛り、「unknownなのにmedium」のような
// verdictとconfidenceの内部矛盾がコード上そもそも作れないようにする(要件4)。
// likely_same に至る経路は「本体名・法人格・前株後株の位置すべて一致」の1つだけ
// (前株後株の位置が異なる場合は unknown になる)なので、confidenceは常にmedium。
export type CompareCompanyNamesResult =
  | (CompareCompanyNamesBase & { verdict: 'likely_same'; confidence: 'medium' })
  | (CompareCompanyNamesBase & { verdict: 'likely_different'; confidence: 'medium' })
  | (CompareCompanyNamesBase & { verdict: 'unknown'; confidence: 'low' });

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

/**
 * "likely_different"の根拠となる「共通トークン+識別要素」の組を探す。
 * 条件: 長さ2文字以上の共通の接頭辞または接尾辞を持ち、かつそれを除いた
 * 残りの部分(識別要素)が両方とも2文字以上ある。
 * 例: 「東京電力」/「東北電力」→ 共通接尾辞「電力」、識別要素「東京」/「東北」。
 * 満たさなければnull(単なる部分一致(包含)はこの関数では検出しない)。
 */
function findDistinguishingElement(a: string, b: string): DistinguishingElement | null {
  const suffixLen = longestCommonSuffixLength(a, b);
  if (suffixLen >= MIN_COMMON_TOKEN_LENGTH) {
    const remainderA = a.slice(0, a.length - suffixLen);
    const remainderB = b.slice(0, b.length - suffixLen);
    if (remainderA.length >= MIN_DISTINGUISHING_LENGTH && remainderB.length >= MIN_DISTINGUISHING_LENGTH) {
      return { commonToken: a.slice(a.length - suffixLen), a: remainderA, b: remainderB, position: 'suffix' };
    }
  }

  const prefixLen = longestCommonPrefixLength(a, b);
  if (prefixLen >= MIN_COMMON_TOKEN_LENGTH) {
    const remainderA = a.slice(prefixLen);
    const remainderB = b.slice(prefixLen);
    if (remainderA.length >= MIN_DISTINGUISHING_LENGTH && remainderB.length >= MIN_DISTINGUISHING_LENGTH) {
      return { commonToken: a.slice(0, prefixLen), a: remainderA, b: remainderB, position: 'prefix' };
    }
  }

  return null;
}

/** generateMatchingKeyの結果2つから、構造化された判定根拠を1つ組み立てる。 */
function buildEvidence(a: MatchingKeyResult, b: MatchingKeyResult): CompareEvidence {
  const aLatinOnly = isLatinOnly(a.matchingKey);
  const bLatinOnly = isLatinOnly(b.matchingKey);
  const aHasJapanese = hasJapaneseChar(a.matchingKey);
  const bHasJapanese = hasJapaneseChar(b.matchingKey);
  const scriptMismatch = (aLatinOnly && bHasJapanese) || (bLatinOnly && aHasJapanese);

  if (scriptMismatch) {
    return {
      scriptMismatch: true,
      bodyMatch: 'none',
      commonTokens: [],
      labelMatch: null,
      positionMatch: null,
      distinguishing: null,
    };
  }

  if (a.matchingKey === b.matchingKey) {
    const labelMatch =
      (a.corporateForm === null && b.corporateForm === null) ||
      (a.corporateForm !== null && b.corporateForm !== null && a.corporateForm.label === b.corporateForm.label);
    const positionMatch =
      a.corporateForm !== null && b.corporateForm !== null
        ? a.corporateForm.position === b.corporateForm.position
        : null;
    return {
      scriptMismatch: false,
      bodyMatch: 'exact',
      commonTokens: [a.matchingKey],
      labelMatch,
      positionMatch,
      distinguishing: null,
    };
  }

  const longer = a.matchingKey.length >= b.matchingKey.length ? a.matchingKey : b.matchingKey;
  const shorter = a.matchingKey.length >= b.matchingKey.length ? b.matchingKey : a.matchingKey;

  if (shorter.length > 0 && longer.includes(shorter)) {
    return {
      scriptMismatch: false,
      bodyMatch: 'partial',
      commonTokens: [shorter],
      labelMatch: null,
      positionMatch: null,
      distinguishing: null,
    };
  }

  const distinguishing = findDistinguishingElement(a.matchingKey, b.matchingKey);
  if (distinguishing) {
    return {
      scriptMismatch: false,
      bodyMatch: 'partial',
      commonTokens: [distinguishing.commonToken],
      labelMatch: null,
      positionMatch: null,
      distinguishing,
    };
  }

  return {
    scriptMismatch: false,
    bodyMatch: 'none',
    commonTokens: [],
    labelMatch: null,
    positionMatch: null,
    distinguishing: null,
  };
}

type VerdictConfidence =
  | { verdict: 'likely_same'; confidence: 'medium' }
  | { verdict: 'likely_different'; confidence: 'medium' }
  | { verdict: 'unknown'; confidence: 'low' };

/** 根拠(CompareEvidence)だけからverdict/confidenceを機械的に決定する。 */
function decide(evidence: CompareEvidence): VerdictConfidence {
  if (evidence.scriptMismatch) {
    return { verdict: 'unknown', confidence: 'low' };
  }

  if (evidence.bodyMatch === 'exact') {
    if (evidence.labelMatch === false) {
      return { verdict: 'unknown', confidence: 'low' };
    }
    if (evidence.positionMatch === false) {
      // 前株・後株は商号の一部であり、「株式会社サンプル」と「サンプル株式会社」は
      // 登記上まったく別の商号になりうる。この相違を"確からしいが弱い"扱い
      // (likely_same/低confidence)で濁さず、"原理的に判断できない"ものとして
      // unknownに統一する(confidenceを下げるだけでは、verdictのみで分岐する
      // 呼び出し側がlikely_sameを取りこぼす)。
      return { verdict: 'unknown', confidence: 'low' };
    }
    return { verdict: 'likely_same', confidence: 'medium' };
  }

  if (evidence.bodyMatch === 'partial') {
    if (evidence.distinguishing) {
      return { verdict: 'likely_different', confidence: 'medium' };
    }
    return { verdict: 'unknown', confidence: 'low' };
  }

  // bodyMatch === 'none'
  return { verdict: 'unknown', confidence: 'low' };
}

const SAME_TRADE_NAME_CAUTION =
  '2006年の会社法施行により類似商号規制が撤廃されており、本店所在地が異なれば同一商号の別法人が登記できます。同一商号の別法人が存在しうるため、確実な同一性判定には法人番号での確認を推奨します。';

/** 根拠(CompareEvidence)だけから理由文を機械生成する。手書きの固定文はここに集約する。 */
function explain(evidence: CompareEvidence): string[] {
  if (evidence.scriptMismatch) {
    return [
      '本体名の文字種が大きく異なります(一方はラテン文字のみ、もう一方は日本語(かな・漢字)を含みます)。' +
        '文字列としての一致度比較自体が原理的に無意味なため、比較(スコアリング)を行わずに判定しました。',
      '一方がもう一方の略称・英語表記である可能性があります(例: 「日本電気株式会社」と「NEC」)。',
    ];
  }

  if (evidence.bodyMatch === 'exact') {
    const reasons = [`本体名が完全に一致しました(共通部分: 「${evidence.commonTokens[0]}」)。`];
    if (evidence.labelMatch === false) {
      reasons.push(
        '本体名は一致しますが、法人格の種類が異なります(辞書上で異なる法人格として認識されました)。' +
          '株式会社から合同会社への変更等、組織変更によって法人格の種類が変わっても法人番号は変わらないため、' +
          '時点の異なる2つのレコードが同一法人を指している可能性を排除できません。そのため積極的に別法人と言える' +
          '(likely_different)とはせず、unknownとしています。',
      );
    } else if (evidence.positionMatch === false) {
      reasons.push(
        '本体名と法人格の種類は一致しますが、前株・後株の位置が異なります(一方は前株、もう一方は後株)。' +
          '前株・後株は商号の一部であり、たとえば「株式会社サンプル」と「サンプル株式会社」は登記上まったく別の商号です。' +
          'したがって表記ゆれの範囲とは限らず、別法人である現実的な可能性があるため、原理的に判断できないものとしてunknownとしています。',
      );
    } else {
      reasons.push(`法人格表記(種類・前株/後株の位置)も一致しました。${SAME_TRADE_NAME_CAUTION}`);
    }
    return reasons;
  }

  if (evidence.bodyMatch === 'partial') {
    if (evidence.distinguishing) {
      const d = evidence.distinguishing;
      const positionLabel = d.position === 'suffix' ? '接尾辞' : '接頭辞';
      return [
        `共通の${positionLabel}「${d.commonToken}」を持ちますが、残りの識別要素が「${d.a}」と「${d.b}」で明確に異なります。` +
          '同じ命名パターンを共有しつつ異なる識別要素で区別される、別法人である可能性が高い組み合わせです(例: 「東京電力」と「東北電力」)。' +
          'ただしこれも文字列上の推定であり、確実な判定ではありません。',
      ];
    }
    return [
      `一方の本体名がもう一方に含まれています(共通部分: 「${evidence.commonTokens[0]}」)。` +
        '支店名・部門名等の付加、表記ゆれ、略称、あるいは別法人、いずれの可能性もあり、機械的には判別できません。',
    ];
  }

  // bodyMatch === 'none'
  return [
    '本体名の文字列に共通する部分が見つかりませんでした。文字列が一致しないこと自体は別法人である証拠にはならず、' +
      '略称・英語表記・通称・旧社名など、本ツールの辞書ではカバーできない別表記である可能性があります。',
  ];
}

const EMPTY_EVIDENCE: CompareEvidence = {
  scriptMismatch: false,
  bodyMatch: 'none',
  commonTokens: [],
  labelMatch: null,
  positionMatch: null,
  distinguishing: null,
};

export function compareCompanyNames(nameA: string, nameB: string): CompareCompanyNamesResult {
  const a = generateMatchingKey(nameA);
  const b = generateMatchingKey(nameB);

  if (a.matchingKey.length === 0 || b.matchingKey.length === 0) {
    return {
      nameA,
      nameB,
      verdict: 'unknown',
      confidence: 'low',
      reasons: ['法人格を除いた本体名が空になったため、比較できません。'],
      notes: COMPARE_NOTES,
      evidence: EMPTY_EVIDENCE,
    };
  }

  const evidence = buildEvidence(a, b);
  const verdictConfidence = decide(evidence);
  const reasons = explain(evidence);

  return {
    nameA,
    nameB,
    ...verdictConfidence,
    reasons,
    notes: COMPARE_NOTES,
    evidence,
  };
}
