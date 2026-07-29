/**
 * 法人名の表記正規化に使う辞書データ。
 *
 * ここでの法人格の一覧は、国税庁法人番号管理室「法人番号について」パンフレット
 * (https://www.houjin-bangou.nta.go.jp/setsumei/pamphlet/images/houjinbangou_gaiyou.pdf)
 * 「設立登記法人への指定」の具体例(株式会社、合名会社、合資会社、合同会社、
 * 一般社団法人、一般財団法人、公益社団法人、公益財団法人、学校法人、宗教法人、
 * 税理士法人、管理組合法人、特定非営利活動法人(NPO法人)、医療法人、社会福祉法人 等)
 * を参考にしているが、実務上の略称表記((株)等)は法令上の定義ではなく商慣習上のもの。
 *
 * 【重要】この辞書は日本に存在するすべての法人格・表記ゆれを網羅するものではない。
 * 対応していない法人格や、辞書に無い略称表記は、法人格として認識されず
 * bodyNameに含まれたまま返る。
 */

export interface CorporateFormEntry {
  /** 正規化後の正式名称 */
  canonical: string;
  /** この法人格として認識する表記のバリエーション(canonical自身を含む) */
  aliases: string[];
  /** 名称の前(前株)に付く表記が一般的に見られるか */
  allowPrefix: boolean;
  /** 名称の後(後株)に付く表記が一般的に見られるか */
  allowSuffix: boolean;
}

export const CORPORATE_FORM_DICTIONARY: CorporateFormEntry[] = [
  { canonical: '株式会社', aliases: ['株式会社', '(株)', '（株）', '㈱'], allowPrefix: true, allowSuffix: true },
  { canonical: '有限会社', aliases: ['有限会社', '(有)', '（有）', '㈲'], allowPrefix: true, allowSuffix: true },
  { canonical: '合同会社', aliases: ['合同会社', '(同)', '（同）'], allowPrefix: true, allowSuffix: true },
  { canonical: '合名会社', aliases: ['合名会社', '(名)', '（名）'], allowPrefix: true, allowSuffix: true },
  { canonical: '合資会社', aliases: ['合資会社', '(資)', '（資）'], allowPrefix: true, allowSuffix: true },
  { canonical: '医療法人社団', aliases: ['医療法人社団'], allowPrefix: true, allowSuffix: false },
  { canonical: '医療法人財団', aliases: ['医療法人財団'], allowPrefix: true, allowSuffix: false },
  { canonical: '医療法人', aliases: ['医療法人'], allowPrefix: true, allowSuffix: false },
  { canonical: '公益社団法人', aliases: ['公益社団法人', '(公社)', '（公社）'], allowPrefix: true, allowSuffix: false },
  { canonical: '一般社団法人', aliases: ['一般社団法人', '(一社)', '（一社）'], allowPrefix: true, allowSuffix: false },
  { canonical: '公益財団法人', aliases: ['公益財団法人', '(公財)', '（公財）'], allowPrefix: true, allowSuffix: false },
  { canonical: '一般財団法人', aliases: ['一般財団法人', '(一財)', '（一財）'], allowPrefix: true, allowSuffix: false },
  {
    canonical: '特定非営利活動法人',
    aliases: ['特定非営利活動法人', 'NPO法人', 'ＮＰＯ法人'],
    allowPrefix: true,
    allowSuffix: false,
  },
  { canonical: '学校法人', aliases: ['学校法人'], allowPrefix: true, allowSuffix: false },
  { canonical: '宗教法人', aliases: ['宗教法人'], allowPrefix: true, allowSuffix: false },
  { canonical: '社会福祉法人', aliases: ['社会福祉法人'], allowPrefix: true, allowSuffix: false },
  { canonical: '税理士法人', aliases: ['税理士法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '弁護士法人', aliases: ['弁護士法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '司法書士法人', aliases: ['司法書士法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '行政書士法人', aliases: ['行政書士法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '監査法人', aliases: ['監査法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '管理組合法人', aliases: ['管理組合法人'], allowPrefix: false, allowSuffix: true },
  { canonical: '事業協同組合', aliases: ['事業協同組合'], allowPrefix: false, allowSuffix: true },
  { canonical: '農業協同組合', aliases: ['農業協同組合'], allowPrefix: false, allowSuffix: true },
  { canonical: '外国会社', aliases: ['外国会社'], allowPrefix: false, allowSuffix: true },
];

/**
 * よく使われる旧字体・異体字 -> 現代の通用字体 の対応表(1文字単位)。
 * 人名・地名・社名に頻出するもののみを収録した非網羅的な一覧であり、
 * ここに無い異体字は変換されずそのまま残る。
 */
export const LEGACY_KANJI_MAP: Record<string, string> = {
  髙: '高',
  﨑: '崎',
  濵: '浜',
  濱: '浜',
  德: '徳',
  國: '国',
  學: '学',
  廣: '広',
  澤: '沢',
  櫻: '桜',
  齋: '斎',
  齊: '斉',
  龍: '竜',
  惠: '恵',
  眞: '真',
  邉: '辺',
  邊: '辺',
  賴: '頼',
  藝: '芸',
  巖: '巌',
  應: '応',
  彌: '弥',
  祢: '禰',
  萬: '万',
  壽: '寿',
  懷: '懐',
};
