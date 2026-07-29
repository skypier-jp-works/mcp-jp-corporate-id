import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { computeCheckDigit, isTwelveDigits, isThirteenDigits } from '../src/checkDigit.js';

describe('computeCheckDigit', () => {
  test('国税庁公表の計算例(700110005901 -> 8)と一致する', () => {
    assert.equal(computeCheckDigit('700110005901'), 8);
  });

  test('国税庁パンフレット掲載例(000012050002 -> 7, 法人番号7000012050002)と一致する', () => {
    assert.equal(computeCheckDigit('000012050002'), 7);
  });

  test('結果は常に1〜9の範囲', () => {
    for (let i = 0; i < 20; i++) {
      const base = String(i).padStart(12, '0');
      const digit = computeCheckDigit(base);
      assert.ok(digit >= 1 && digit <= 9, `digit ${digit} out of range for base ${base}`);
    }
  });
});

describe('isTwelveDigits / isThirteenDigits', () => {
  test('正しい桁数の半角数字のみ受け付ける', () => {
    assert.equal(isTwelveDigits('123456789012'), true);
    assert.equal(isTwelveDigits('12345678901'), false);
    assert.equal(isTwelveDigits('1234567890123'), false);
    assert.equal(isTwelveDigits('12345678901a'), false);
    assert.equal(isThirteenDigits('1234567890123'), true);
    assert.equal(isThirteenDigits('123456789012'), false);
  });
});
