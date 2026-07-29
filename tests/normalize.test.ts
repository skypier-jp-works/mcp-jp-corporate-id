import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { extractDigits, parseInvoiceNumberInput } from '../src/normalize.js';

describe('extractDigits', () => {
  test('全角数字・ハイフン・空白を取り除いて半角数字のみにする', () => {
    assert.equal(extractDigits('８７００１１０-００５-９０１'), '8700110005901');
    assert.equal(extractDigits(' 8700 1100 05901 '), '8700110005901');
    assert.equal(extractDigits('8700-1100-05901'), '8700110005901');
    assert.equal(extractDigits('8700ー1100ー05901'), '8700110005901'); // 長音記号
  });
});

describe('parseInvoiceNumberInput', () => {
  test('半角Tと数字13桁を正しく認識する', () => {
    const r = parseInvoiceNumberInput('T8700110005901');
    assert.equal(r.normalized, 'T8700110005901');
    assert.equal(r.digits13, '8700110005901');
  });

  test('全角T・全角数字・区切り記号混在を正規化する', () => {
    const r = parseInvoiceNumberInput('Ｔー８７００１１０００５９０１');
    assert.equal(r.normalized, 'T8700110005901');
    assert.equal(r.digits13, '8700110005901');
  });

  test('小文字tも受け付ける', () => {
    const r = parseInvoiceNumberInput('t8700110005901');
    assert.equal(r.digits13, '8700110005901');
  });

  test('Tがない、桁数が違う場合はdigits13がnull', () => {
    assert.equal(parseInvoiceNumberInput('8700110005901').digits13, null);
    assert.equal(parseInvoiceNumberInput('T870011000590').digits13, null);
    assert.equal(parseInvoiceNumberInput('Tabcdefghijklm').digits13, null);
  });
});
