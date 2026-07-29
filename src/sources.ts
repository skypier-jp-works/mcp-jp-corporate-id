/**
 * 一次資料の出典一覧。すべてのツール応答に、実際に使用した出典を含める。
 * URLは実際にWebFetch/ブラウザで開いて内容を確認した上で記載している。
 */

/** この一覧を最後に一次資料と突き合わせて確認した日付 */
export const DATA_VERIFIED_ON = '2026-07-29';

export interface SourceRef {
  label: string;
  url: string;
}

/** 検査用数字(チェックデジット)の算式。財務省令2条(法人番号の指定等に関する省令)。 */
export const CHECK_DIGIT_FORMULA_SOURCE: SourceRef = {
  label: '国税庁法人番号公表サイト「チェックデジットの計算」',
  url: 'https://www.houjin-bangou.nta.go.jp/documents/checkdigit.pdf',
};

/** 法人番号の構成(13桁=検査用数字1桁+基礎番号12桁)。政令35条・財務省令2条。 */
export const NUMBER_STRUCTURE_SOURCE: SourceRef = {
  label: '国税庁法人番号公表サイト「法人番号の構成」',
  url: 'https://www.houjin-bangou.nta.go.jp/documents/houjinbangounokousei.pdf',
};

/** 法人番号制度の概要(指定対象者、国の機関・地方公共団体・設立登記法人の区分等)。 */
export const HOUJIN_BANGOU_GAIYOU_SOURCE: SourceRef = {
  label: '国税庁法人番号管理室「法人番号について」(概要パンフレット)',
  url: 'https://www.houjin-bangou.nta.go.jp/setsumei/pamphlet/images/houjinbangou_gaiyou.pdf',
};

/** 行政手続における特定の個人を識別するための番号の利用等に関する法律(番号法) */
export const MYNUMBER_ACT_SOURCE: SourceRef = {
  label: '行政手続における特定の個人を識別するための番号の利用等に関する法律(平成25年法律第27号) 第39条',
  url: 'https://laws.e-gov.go.jp/law/425AC0000000027',
};

/** 番号法施行令 第35条(法人番号の構成)・第36条(国の機関の指定単位) */
export const MYNUMBER_ORDER_SOURCE: SourceRef = {
  label: '行政手続における特定の個人を識別するための番号の利用等に関する法律施行令(平成26年政令第155号) 第35条・第36条',
  url: 'https://laws.e-gov.go.jp/law/426CO0000000155',
};

/** 法人番号の指定等に関する省令(平成26年財務省令第70号) 第2条(検査用数字算式)・第3条(設立登記法人以外の基礎番号) */
export const MYNUMBER_MOF_ORDINANCE_SOURCE: SourceRef = {
  label: '法人番号の指定等に関する省令(平成26年財務省令第70号) 第2条・第3条',
  url: 'https://laws.e-gov.go.jp/law/426M60000040070',
};

/** 商業登記規則 第1条の2(会社法人等番号の記録) */
export const COMMERCIAL_REGISTRATION_RULES_SOURCE: SourceRef = {
  label: '商業登記規則(昭和39年法務省令第23号) 第1条の2(会社法人等番号の記録)',
  url: 'https://laws.e-gov.go.jp/law/339M50000010023',
};

/** インボイス制度 適格請求書発行事業者の登録番号の構成 */
export const INVOICE_NUMBER_SOURCE: SourceRef = {
  label: '国税庁インボイス制度適格請求書発行事業者公表サイト「登録番号とは」',
  url: 'https://www.invoice-kohyo.nta.go.jp/about-toroku/index.html',
};
