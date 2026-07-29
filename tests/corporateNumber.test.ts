import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBaseNumberStructure } from '../src/corporateNumber.js';

describe('analyzeBaseNumberStructure', () => {
  test('国の機関(立法機関): 0000-11', () => {
    const r = analyzeBaseNumberStructure('000011123456');
    assert.equal(r.category, 'national_organ_legislative');
    assert.equal(r.serialNumber, '123456');
  });

  test('国の機関(行政機関): 0000-12', () => {
    const r = analyzeBaseNumberStructure('000012123456');
    assert.equal(r.category, 'national_organ_administrative');
  });

  test('国の機関(司法機関): 0000-13', () => {
    const r = analyzeBaseNumberStructure('000013123456');
    assert.equal(r.category, 'national_organ_judicial');
  });

  test('地方公共団体: 0000-20', () => {
    const r = analyzeBaseNumberStructure('000020123456');
    assert.equal(r.category, 'local_government');
    assert.equal(r.localGovernmentSubCode, '20');
    assert.match(r.note ?? '', /確認できていません/);
  });

  test('地方公共団体: 0000-30', () => {
    const r = analyzeBaseNumberStructure('000030123456');
    assert.equal(r.category, 'local_government');
    assert.equal(r.localGovernmentSubCode, '30');
  });

  test('設立登記法人: 典型的な登記所コード範囲内', () => {
    const r = analyzeBaseNumberStructure('010001000001');
    assert.equal(r.category, 'registered_corporation');
    assert.equal(r.registryOfficeCode, '0100');
    assert.equal(r.organizationTypeCode, '01');
    assert.equal(r.serialNumber, '000001');
    assert.equal(r.registryOfficeCodeInTypicalRange, true);
    // 組織区分の数字と法人種別の対応表は一次資料で確認できていないため、
    // 範囲が典型的であっても、その旨の注記は常に付く。
    assert.match(r.note ?? '', /組織区分/);
    assert.doesNotMatch(r.note ?? '', /典型的ではない/);
  });

  test('設立登記法人: 登記所コードが典型的な範囲外だと注記が付く', () => {
    const r = analyzeBaseNumberStructure('005000000001');
    assert.equal(r.category, 'registered_corporation');
    assert.equal(r.registryOfficeCodeInTypicalRange, false);
    assert.match(r.note ?? '', /典型的ではない/);
  });

  test('設立登記のない法人・人格のない社団等: 先頭が7', () => {
    const r = analyzeBaseNumberStructure('700000000001');
    assert.equal(r.category, 'unregistered_corporation_or_unincorporated_association');
    assert.equal(r.serialNumber, '00000000001');
  });

  test('未使用領域: 先頭が6,8,9', () => {
    for (const lead of ['6', '8', '9']) {
      const r = analyzeBaseNumberStructure(`${lead}00000000001`);
      assert.equal(r.category, 'unused_range');
    }
  });
});
