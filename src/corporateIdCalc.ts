import { ValidationError } from './errors.js';
import { extractDigits, parseInvoiceNumberInput } from './normalize.js';
import { computeCheckDigit, isTwelveDigits, isThirteenDigits } from './checkDigit.js';
import { analyzeBaseNumberStructure, type CorporateNumberStructure } from './corporateNumber.js';
import {
  CHECK_DIGIT_FORMULA_SOURCE,
  NUMBER_STRUCTURE_SOURCE,
  MYNUMBER_ORDER_SOURCE,
  MYNUMBER_MOF_ORDINANCE_SOURCE,
  INVOICE_NUMBER_SOURCE,
  DATA_VERIFIED_ON,
  type SourceRef,
} from './sources.js';

export { ValidationError };

const FORMAT_DISCLAIMER =
  '本ツールは番号の「形式(桁数・検査用数字)」のみを検証します。法人が実在するか、インボイス登録が有効かどうかは保証しません。実在確認には国税庁法人番号公表サイト・適格請求書発行事業者公表サイトを直接ご確認ください。';

const MYNUMBER_CAUTION =
  '12桁の数字は、会社法人等番号だけでなく個人番号(マイナンバー)とも桁数が同じです。マイナンバー(個人番号)は入力しないでください。本ツールは番号の種別(法人の番号か個人番号か)を判定できません。';

function baseResponse(sources: SourceRef[]) {
  return {
    disclaimer: FORMAT_DISCLAIMER,
    dataVerifiedOn: DATA_VERIFIED_ON,
    sources,
  };
}

// ---------------------------------------------------------------------------
// 1. validate_corporate_number
// ---------------------------------------------------------------------------

export interface ValidateCorporateNumberInput {
  corporateNumber: string;
}

export function validateCorporateNumber(input: ValidateCorporateNumberInput) {
  const normalized = extractDigits(input.corporateNumber);

  if (!isThirteenDigits(normalized)) {
    return {
      normalized,
      valid: false,
      reason: `正規化後の桁数が13桁ではありません(${normalized.length}桁)。法人番号は13桁の数字です。`,
      expectedCheckDigit: null,
      actualCheckDigit: null,
      ...baseResponse([CHECK_DIGIT_FORMULA_SOURCE, NUMBER_STRUCTURE_SOURCE]),
    };
  }

  const actualCheckDigit = Number(normalized[0]);
  const base12 = normalized.slice(1);
  const expectedCheckDigit = computeCheckDigit(base12);
  const valid = actualCheckDigit === expectedCheckDigit;

  return {
    normalized,
    valid,
    reason: valid ? null : '検査用数字が一致しません。番号の入力誤りの可能性があります。',
    expectedCheckDigit,
    actualCheckDigit,
    ...baseResponse([CHECK_DIGIT_FORMULA_SOURCE, NUMBER_STRUCTURE_SOURCE]),
  };
}

// ---------------------------------------------------------------------------
// 2. calculate_check_digit
// ---------------------------------------------------------------------------

export interface CalculateCheckDigitInput {
  companyCorporateNumber: string;
}

export function calculateCheckDigit(input: CalculateCheckDigitInput) {
  const normalizedBaseNumber = extractDigits(input.companyCorporateNumber);

  if (!isTwelveDigits(normalizedBaseNumber)) {
    throw new ValidationError(
      `会社法人等番号は正規化後にちょうど12桁の数字である必要があります(受け取った値は${normalizedBaseNumber.length}桁でした)。`,
    );
  }

  const checkDigit = computeCheckDigit(normalizedBaseNumber);
  const corporateNumber = `${checkDigit}${normalizedBaseNumber}`;

  const structure = analyzeBaseNumberStructure(normalizedBaseNumber);
  const note =
    structure.category === 'registered_corporation' && structure.registryOfficeCodeInTypicalRange === false
      ? '登記所コードが一次資料で確認した典型的な範囲(0100〜5000)外です。会社法人等番号として典型的ではない可能性があります。'
      : null;

  return {
    normalizedBaseNumber,
    checkDigit,
    corporateNumber,
    caution: MYNUMBER_CAUTION,
    note,
    ...baseResponse([CHECK_DIGIT_FORMULA_SOURCE, NUMBER_STRUCTURE_SOURCE]),
  };
}

// ---------------------------------------------------------------------------
// 3. validate_invoice_number
// ---------------------------------------------------------------------------

export interface ValidateInvoiceNumberInput {
  invoiceNumber: string;
}

export function validateInvoiceNumber(input: ValidateInvoiceNumberInput) {
  const { normalized, digits13 } = parseInvoiceNumberInput(input.invoiceNumber);

  if (digits13 === null) {
    return {
      normalized,
      formatValid: false,
      entityType: 'invalid' as const,
      checkDigitVerified: false,
      note: 'インボイス登録番号は "T" + 半角数字13桁である必要があります。',
      ...baseResponse([INVOICE_NUMBER_SOURCE]),
    };
  }

  const actualCheckDigit = Number(digits13[0]);
  const base12 = digits13.slice(1);
  const expectedCheckDigit = computeCheckDigit(base12);
  const matchesCorporateNumberFormula = actualCheckDigit === expectedCheckDigit;

  if (matchesCorporateNumberFormula) {
    return {
      normalized,
      formatValid: true,
      entityType: 'corporate' as const,
      checkDigitVerified: true,
      note: '法人番号としての検査用数字と一致しました。',
      ...baseResponse([INVOICE_NUMBER_SOURCE, CHECK_DIGIT_FORMULA_SOURCE, NUMBER_STRUCTURE_SOURCE]),
    };
  }

  return {
    normalized,
    formatValid: true,
    entityType: 'individual_or_other' as const,
    checkDigitVerified: false,
    note:
      '形式(T+13桁の数字)は正しいですが、法人番号としての検査用数字とは一致しませんでした。個人事業者・人格のない社団等に割り当てられる番号は、' +
      'マイナンバーとも法人番号とも重複しない国税庁独自の13桁の番号であり、その検査用数字の算出方法は調査した範囲では公表を確認できていません。' +
      'そのため、この場合は形式検証のみで、数学的な検証はできません。',
    ...baseResponse([INVOICE_NUMBER_SOURCE]),
  };
}

// ---------------------------------------------------------------------------
// 4. parse_corporate_number
// ---------------------------------------------------------------------------

export interface ParseCorporateNumberInput {
  corporateNumber: string;
}

export function parseCorporateNumber(input: ParseCorporateNumberInput) {
  const normalized = extractDigits(input.corporateNumber);

  if (!isThirteenDigits(normalized)) {
    throw new ValidationError(
      `法人番号は正規化後にちょうど13桁の数字である必要があります(受け取った値は${normalized.length}桁でした)。`,
    );
  }

  const actualCheckDigit = Number(normalized[0]);
  const base12 = normalized.slice(1);
  const expectedCheckDigit = computeCheckDigit(base12);
  const checkDigitValid = actualCheckDigit === expectedCheckDigit;

  const structure: CorporateNumberStructure = analyzeBaseNumberStructure(base12);

  return {
    normalized,
    checkDigitValid,
    ...structure,
    ...baseResponse([NUMBER_STRUCTURE_SOURCE, MYNUMBER_ORDER_SOURCE, MYNUMBER_MOF_ORDINANCE_SOURCE]),
  };
}
