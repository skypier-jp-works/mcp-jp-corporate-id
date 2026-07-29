import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCorporateNumber,
  calculateCheckDigit,
  validateInvoiceNumber,
  parseCorporateNumber,
  ValidationError,
} from '../src/corporateIdCalc.js';

const VALID_CORPORATE_NUMBER = '8700110005901'; // 国税庁公表例(会社法人等番号700110005901 -> CD8)
const VALID_BASE_NUMBER = '700110005901';

describe('validateCorporateNumber', () => {
  test('正しい検査用数字はvalid:true', () => {
    const r = validateCorporateNumber({ corporateNumber: VALID_CORPORATE_NUMBER });
    assert.equal(r.valid, true);
    assert.equal(r.expectedCheckDigit, 8);
    assert.equal(r.actualCheckDigit, 8);
    assert.equal(r.normalized, VALID_CORPORATE_NUMBER);
  });

  test('全角・ハイフン混在の入力を正規化してから検証する', () => {
    const r = validateCorporateNumber({ corporateNumber: '８７００-１１００-０５９０１' });
    assert.equal(r.valid, true);
    assert.equal(r.normalized, VALID_CORPORATE_NUMBER);
  });

  test('検査用数字が誤っているとvalid:false', () => {
    const wrong = '1700110005901'; // 先頭を8から1に変更
    const r = validateCorporateNumber({ corporateNumber: wrong });
    assert.equal(r.valid, false);
    assert.match(r.reason ?? '', /一致しません/);
  });

  test('13桁でない場合はエラーではなくvalid:falseで返す', () => {
    const r = validateCorporateNumber({ corporateNumber: '12345' });
    assert.equal(r.valid, false);
    assert.match(r.reason ?? '', /13桁/);
  });

  test('応答には出典と免責事項が含まれる', () => {
    const r = validateCorporateNumber({ corporateNumber: VALID_CORPORATE_NUMBER });
    assert.ok(r.sources.length > 0);
    assert.match(r.disclaimer, /実在/);
  });
});

describe('calculateCheckDigit', () => {
  test('会社法人等番号12桁から法人番号13桁を算出する', () => {
    const r = calculateCheckDigit({ companyCorporateNumber: VALID_BASE_NUMBER });
    assert.equal(r.checkDigit, 8);
    assert.equal(r.corporateNumber, VALID_CORPORATE_NUMBER);
    assert.equal(r.normalizedBaseNumber, VALID_BASE_NUMBER);
  });

  test('マイナンバー混入注意の固定文言を必ず含む', () => {
    const r = calculateCheckDigit({ companyCorporateNumber: VALID_BASE_NUMBER });
    assert.match(r.caution, /マイナンバー/);
    assert.match(r.caution, /個人番号/);
  });

  test('12桁でない場合はValidationErrorを投げる(パディング等はしない)', () => {
    assert.throws(() => calculateCheckDigit({ companyCorporateNumber: '123' }), ValidationError);
    assert.throws(() => calculateCheckDigit({ companyCorporateNumber: '1234567890123' }), ValidationError);
  });

  test('エラーメッセージに生の入力値そのものを含めない(桁数のみ言及)', () => {
    try {
      calculateCheckDigit({ companyCorporateNumber: '999999' });
      assert.fail('should have thrown');
    } catch (err) {
      assert.ok(err instanceof ValidationError);
      assert.doesNotMatch((err as Error).message, /999999/);
    }
  });

  test('全角・区切り記号混在の入力を正規化する', () => {
    const r = calculateCheckDigit({ companyCorporateNumber: '７００-１１０-００５９０１' });
    assert.equal(r.corporateNumber, VALID_CORPORATE_NUMBER);
  });
});

describe('validateInvoiceNumber', () => {
  test('法人番号と一致する場合はentityType:corporate、checkDigitVerified:true', () => {
    const r = validateInvoiceNumber({ invoiceNumber: `T${VALID_CORPORATE_NUMBER}` });
    assert.equal(r.formatValid, true);
    assert.equal(r.entityType, 'corporate');
    assert.equal(r.checkDigitVerified, true);
  });

  test('法人番号と一致しない場合はentityType:individual_or_other、数学的検証は不可の旨を返す', () => {
    // 13桁の数字だがチェックデジットの式には合致しない値
    const r = validateInvoiceNumber({ invoiceNumber: 'T1234567890123' });
    assert.equal(r.formatValid, true);
    assert.equal(r.entityType, 'individual_or_other');
    assert.equal(r.checkDigitVerified, false);
    assert.match(r.note, /検査用数字の算出方法/);
  });

  test('T+13桁の形式でない場合はformatValid:falseで返す(例外にしない)', () => {
    const r = validateInvoiceNumber({ invoiceNumber: '12345' });
    assert.equal(r.formatValid, false);
    assert.equal(r.entityType, 'invalid');
  });

  test('全角T・区切り記号を正規化して受け付ける', () => {
    const r = validateInvoiceNumber({ invoiceNumber: `Ｔー${VALID_CORPORATE_NUMBER}` });
    assert.equal(r.formatValid, true);
    assert.equal(r.entityType, 'corporate');
  });
});

describe('parseCorporateNumber', () => {
  test('国税庁公表例(検査用数字8)は先頭桁が7のため「設立登記のない法人・人格のない社団等」区分になる', () => {
    // 700110005901 は checkdigit.pdf のチェックデジット計算例(仮定の数字)であり、
    // 実在の会社法人等番号ではない。基礎番号の構造上は先頭桁が7のため、
    // 国税庁の区分表(houjinbangounokousei.pdf)に従いこの区分になる。
    const r = parseCorporateNumber({ corporateNumber: VALID_CORPORATE_NUMBER });
    assert.equal(r.checkDigitValid, true);
    assert.equal(r.category, 'unregistered_corporation_or_unincorporated_association');
    assert.equal(r.serialNumber, '00110005901');
  });

  test('設立登記法人(登記所コードが典型的な範囲内)の内訳を返す', () => {
    const registeredCorporateNumber = '6010001000001'; // 基礎番号010001000001のチェックデジットは6
    const r = parseCorporateNumber({ corporateNumber: registeredCorporateNumber });
    assert.equal(r.checkDigitValid, true);
    assert.equal(r.category, 'registered_corporation');
    assert.equal(r.registryOfficeCode, '0100');
    assert.equal(r.organizationTypeCode, '01');
    assert.equal(r.serialNumber, '000001');
    assert.equal(r.registryOfficeCodeInTypicalRange, true);
  });

  test('13桁でない場合はValidationErrorを投げる', () => {
    assert.throws(() => parseCorporateNumber({ corporateNumber: '123' }), ValidationError);
  });

  test('検査用数字が誤っていてもcheckDigitValid:falseとして構造は返す', () => {
    const r = parseCorporateNumber({ corporateNumber: '1700110005901' });
    assert.equal(r.checkDigitValid, false);
    assert.equal(r.category, 'unregistered_corporation_or_unincorporated_association');
  });
});
