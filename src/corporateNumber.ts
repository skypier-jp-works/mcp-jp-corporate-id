/**
 * 法人番号の基礎番号12桁の構造解析。
 *
 * 出典: 国税庁法人番号公表サイト「法人番号の構成」
 * https://www.houjin-bangou.nta.go.jp/documents/houjinbangounokousei.pdf
 * 行政手続における特定の個人を識別するための番号の利用等に関する法律施行令 第35条・第36条
 * (https://laws.e-gov.go.jp/law/426CO0000000155)
 *
 * 【一次資料で確認できた区分】(基礎番号12桁を左から1〜12桁目として)
 * - 1〜6桁目が"000011" -> 国の機関(立法機関)、7〜12桁目が一連番号(6桁)
 * - 1〜6桁目が"000012" -> 国の機関(行政機関)
 * - 1〜6桁目が"000013" -> 国の機関(司法機関)
 * - 1〜6桁目が"000020" -> 地方公共団体(区分1)
 * - 1〜6桁目が"000030" -> 地方公共団体(区分2)
 *   ※ 「区分1」「区分2」が具体的に都道府県/市町村のいずれを指すかは、
 *      調査した一次資料の範囲では明記を確認できなかった(未検証)。
 * - 上記以外で1桁目が0〜5 -> 設立登記法人。会社法人等番号(12桁)そのものであり、
 *   1〜4桁目=登記所コード、5〜6桁目=組織区分、7〜12桁目=一連番号(6桁)。
 *   登記所コードは0100〜5000程度の範囲(一次資料の図表で確認)。
 *   ※ 組織区分(5〜6桁目)の具体的な数字と法人の種類(株式会社等)との対応表は、
 *      商業登記規則第1条の2等の条文を確認した範囲では数字コードとして
 *      明記されておらず、公表された一次資料からは確認できなかった(未検証)。
 *      このため本ツールでは、組織区分の生の2桁の数字のみを返し、
 *      法人種別のラベル付けは行わない。
 * - 1桁目が7 -> 設立登記のない法人・人格のない社団等。2〜12桁目が一連番号(11桁)。
 * - 1桁目が6, 8, 9 -> 未使用領域。
 */

export type CorporateNumberCategory =
  | 'national_organ_legislative'
  | 'national_organ_administrative'
  | 'national_organ_judicial'
  | 'local_government'
  | 'registered_corporation'
  | 'unregistered_corporation_or_unincorporated_association'
  | 'unused_range';

export interface CorporateNumberStructure {
  category: CorporateNumberCategory;
  /** 設立登記法人の場合のみ: 登記所コード(4桁) */
  registryOfficeCode: string | null;
  /**
   * 設立登記法人の場合のみ: 組織区分の生の2桁("01"等)。
   * 数字と法人種別の対応は一次資料で確認できていないため、ラベル化はしない。
   */
  organizationTypeCode: string | null;
  /**
   * 設立登記法人の場合、登記所コードが一次資料で確認した典型的な範囲(0100〜5000)内かどうか。
   * 範囲外の場合、典型的な会社法人等番号ではない可能性がある(マイナンバー等の誤入力の可能性を含む)。
   */
  registryOfficeCodeInTypicalRange: boolean | null;
  /** 地方公共団体の場合のみ: "20" または "30" (意味は未検証) */
  localGovernmentSubCode: string | null;
  /** 一連番号(桁数は区分により異なる) */
  serialNumber: string;
  /** 詳細区分が一次資料で確認できなかった場合の注記 */
  note: string | null;
}

const TYPICAL_REGISTRY_OFFICE_CODE_MIN = '0100';
const TYPICAL_REGISTRY_OFFICE_CODE_MAX = '5000';

/** base12 はちょうど12桁の半角数字であること(呼び出し側で保証する)。 */
export function analyzeBaseNumberStructure(base12: string): CorporateNumberStructure {
  const head4 = base12.slice(0, 4);
  const head6 = base12.slice(0, 6);
  const leadDigit = base12[0];

  if (head4 === '0000') {
    const sub = base12.slice(4, 6);
    const serialNumber = base12.slice(6, 12);
    switch (sub) {
      case '11':
        return emptyResult('national_organ_legislative', serialNumber);
      case '12':
        return emptyResult('national_organ_administrative', serialNumber);
      case '13':
        return emptyResult('national_organ_judicial', serialNumber);
      case '20':
        return {
          ...emptyResult('local_government', serialNumber),
          localGovernmentSubCode: '20',
          note: '地方公共団体の区分("20"/"30")が具体的に何を指すかは一次資料で確認できていません。',
        };
      case '30':
        return {
          ...emptyResult('local_government', serialNumber),
          localGovernmentSubCode: '30',
          note: '地方公共団体の区分("20"/"30")が具体的に何を指すかは一次資料で確認できていません。',
        };
      default:
        return {
          ...emptyResult('unused_range', serialNumber),
          note: '国税庁の資料で確認した範囲では未使用とされている区分です。',
        };
    }
  }

  if (leadDigit === '7') {
    return emptyResult('unregistered_corporation_or_unincorporated_association', base12.slice(1, 12));
  }

  if (leadDigit === '6' || leadDigit === '8' || leadDigit === '9') {
    return {
      ...emptyResult('unused_range', base12.slice(1, 12)),
      note: '国税庁の資料で確認した範囲では未使用とされている区分です。',
    };
  }

  // 残りは設立登記法人(会社法人等番号)の区分
  const registryOfficeCode = head4;
  const organizationTypeCode = base12.slice(4, 6);
  const serialNumber = base12.slice(6, 12);
  const inTypicalRange =
    registryOfficeCode >= TYPICAL_REGISTRY_OFFICE_CODE_MIN && registryOfficeCode <= TYPICAL_REGISTRY_OFFICE_CODE_MAX;

  return {
    category: 'registered_corporation',
    registryOfficeCode,
    organizationTypeCode,
    registryOfficeCodeInTypicalRange: inTypicalRange,
    localGovernmentSubCode: null,
    serialNumber,
    note:
      '組織区分(5〜6桁目)の数字と法人の種類(株式会社等)の対応表は、調査した一次資料の範囲では確認できませんでした。生の2桁の数字のみを返します。' +
      (inTypicalRange
        ? ''
        : ' また、登記所コードが一次資料で確認した典型的な範囲(0100〜5000)外です。会社法人等番号として典型的ではない可能性があります。'),
  };
}

function emptyResult(category: CorporateNumberCategory, serialNumber: string): CorporateNumberStructure {
  return {
    category,
    registryOfficeCode: null,
    organizationTypeCode: null,
    registryOfficeCodeInTypicalRange: null,
    localGovernmentSubCode: null,
    serialNumber,
    note: null,
  };
}
