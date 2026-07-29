/**
 * 検査用数字(チェックデジット)の計算。
 *
 * 出典: 国税庁法人番号公表サイト「チェックデジットの計算」
 * https://www.houjin-bangou.nta.go.jp/documents/checkdigit.pdf
 * および「法人番号の構成」https://www.houjin-bangou.nta.go.jp/documents/houjinbangounokousei.pdf
 * (行政手続における特定の個人を識別するための番号の利用等に関する法律施行令 第35条第1項、
 *  法人番号の指定等に関する省令(平成26年財務省令第70号) 第2条)
 *
 * 【算式】9 - (Σ[n=1..12] Pn×Qn を 9 で除した余り)
 * Pn: 基礎番号(12桁)の最下位の桁を1桁目としたときのn桁目の数字
 * Qn: nが奇数のとき1、nが偶数のとき2
 */

/** base12 は半角数字のみからなる、ちょうど12桁の文字列であること(呼び出し側で保証する)。 */
export function computeCheckDigit(base12: string): number {
  let total = 0;
  for (let index = 0; index < 12; index++) {
    // index=0が基礎番号の最上位桁(n=12)、index=11が最下位桁(n=1)
    const n = 12 - index;
    const digit = Number(base12[index]);
    const q = n % 2 === 1 ? 1 : 2;
    total += digit * q;
  }
  const remainder = total % 9;
  return 9 - remainder;
}

export function isTwelveDigits(value: string): boolean {
  return /^\d{12}$/.test(value);
}

export function isThirteenDigits(value: string): boolean {
  return /^\d{13}$/.test(value);
}
