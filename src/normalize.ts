/**
 * 全角/半角、ハイフン類、空白類の表記ゆれを吸収するための共通正規化ユーティリティ。
 * 番号系(法人番号・インボイス登録番号)の入力正規化で使う。
 */

// NFKC正規化で全角英数字・全角記号の多くは半角に変換される(例: １２３ -> 123, Ｔ -> T)。
function toHalfWidth(input: string): string {
  return input.normalize('NFKC');
}

// NFKCでは変換されない、日本語文書で区切り記号として使われがちな文字類
// (長音記号「ー」、各種ハイフン・ダッシュ・マイナス記号、全角スペース等)。
const SEPARATOR_CHARS = /[\s　\-‐-―−ー]/g;

/** 数字以外(区切り記号・空白等)をすべて取り除き、数字だけの文字列を返す。 */
export function extractDigits(input: string): string {
  return toHalfWidth(input).replace(/[^0-9]/g, '');
}

export interface InvoiceNumberParts {
  /** 正規化後の表記("T"+13桁の数字。区切り記号は除去済み) */
  normalized: string;
  /** "T"を除いた13桁の数字部分(形式が正しくない場合は null) */
  digits13: string | null;
}

/**
 * インボイス登録番号の入力を正規化する。
 * 全角/半角の"T"、区切り記号(ハイフン・長音記号・空白等)を許容し、
 * "T"+半角数字13桁の形に正規化する。
 */
export function parseInvoiceNumberInput(input: string): InvoiceNumberParts {
  const halfWidth = toHalfWidth(input);
  const stripped = halfWidth.replace(SEPARATOR_CHARS, '');
  const match = /^([Tt])(\d+)$/.exec(stripped);
  if (!match) {
    return { normalized: stripped, digits13: null };
  }
  const digits = match[2];
  const normalized = `T${digits}`;
  return {
    normalized,
    digits13: digits.length === 13 ? digits : null,
  };
}
