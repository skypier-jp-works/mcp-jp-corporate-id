import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCompanyName, generateMatchingKey, compareCompanyNames, ValidationError } from '../src/companyName.js';

describe('normalizeCompanyName', () => {
  test('後株(株式会社が末尾)を認識する', () => {
    const r = normalizeCompanyName('国税商事株式会社');
    assert.deepEqual(r.corporateForm, { label: '株式会社', position: 'suffix' });
    assert.equal(r.bodyName, '国税商事');
  });

  test('前株(株式会社が先頭)を認識する', () => {
    const r = normalizeCompanyName('株式会社国税商事');
    assert.deepEqual(r.corporateForm, { label: '株式会社', position: 'prefix' });
    assert.equal(r.bodyName, '国税商事');
  });

  test('(株)・（株）・㈱ の略記をすべて株式会社として認識する', () => {
    assert.equal(normalizeCompanyName('(株)国税商事').corporateForm?.label, '株式会社');
    assert.equal(normalizeCompanyName('（株）国税商事').corporateForm?.label, '株式会社');
    assert.equal(normalizeCompanyName('㈱国税商事').corporateForm?.label, '株式会社');
    assert.equal(normalizeCompanyName('国税商事(株)').corporateForm?.label, '株式会社');
  });

  test('NPO法人の表記ゆれを認識する', () => {
    assert.equal(normalizeCompanyName('NPO法人まちづくり').corporateForm?.label, '特定非営利活動法人');
    assert.equal(normalizeCompanyName('ＮＰＯ法人まちづくり').corporateForm?.label, '特定非営利活動法人');
  });

  test('医療法人社団を医療法人より優先して認識する(部分一致誤爆の回避)', () => {
    const r = normalizeCompanyName('医療法人社団健康会');
    assert.equal(r.corporateForm?.label, '医療法人社団');
    assert.equal(r.bodyName, '健康会');
  });

  test('主要な旧字体・異体字を現代字体に統一する', () => {
    assert.equal(normalizeCompanyName('髙橋商店').normalized, '高橋商店');
    assert.equal(normalizeCompanyName('山﨑製作所').normalized, '山崎製作所');
  });

  test('該当する法人格がない場合はcorporateForm:null、本体名はそのまま', () => {
    const r = normalizeCompanyName('個人商店たろう');
    assert.equal(r.corporateForm, null);
    assert.equal(r.bodyName, '個人商店たろう');
  });

  test('空文字はValidationError', () => {
    assert.throws(() => normalizeCompanyName('   '), ValidationError);
  });
});

describe('generateMatchingKey', () => {
  test('法人格の位置・表記が違っても本体名が同じならキーが一致する', () => {
    const a = generateMatchingKey('株式会社国税商事');
    const b = generateMatchingKey('国税商事(株)');
    assert.equal(a.matchingKey, b.matchingKey);
  });

  test('本体名内の空白は除去される', () => {
    const r = generateMatchingKey('株式会社 国税 商事');
    assert.equal(r.matchingKey, '国税商事');
  });
});

describe('compareCompanyNames', () => {
  test('本体名・法人格ともに一致 -> likely_same/high', () => {
    const r = compareCompanyNames('株式会社国税商事', '株式会社国税商事');
    assert.equal(r.verdict, 'likely_same');
    assert.equal(r.confidence, 'high');
  });

  test('本体名は一致・法人格表記のみ違う(前株/後株、略記) -> likely_same/high', () => {
    const r = compareCompanyNames('株式会社国税商事', '国税商事(株)');
    assert.equal(r.verdict, 'likely_same');
    assert.equal(r.confidence, 'high');
  });

  test('本体名は一致・法人格の種類自体が異なる -> likely_same/medium', () => {
    const r = compareCompanyNames('国税商事株式会社', '国税商事合同会社');
    assert.equal(r.verdict, 'likely_same');
    assert.equal(r.confidence, 'medium');
  });

  test('株式会社サンプル と サンプル(株) -> likely_same/high(前株・後株・略記の違いのみ)', () => {
    const r = compareCompanyNames('株式会社サンプル', 'サンプル(株)');
    assert.equal(r.verdict, 'likely_same');
    assert.equal(r.confidence, 'high');
  });

  test('部分一致だが断定できない場合は unknown を返す(誤判定を避ける)', () => {
    const r = compareCompanyNames('株式会社国税商事', '株式会社国税商事東京支店');
    assert.equal(r.verdict, 'unknown');
  });

  test('日本電気株式会社 と NEC -> unknown(文字種ガードにより比較前に判定不能)', () => {
    // 実際には同一法人(NECは日本電気株式会社の略称)。文字種(日本語 vs ラテン文字のみ)が
    // 大きく異なるため、スコアリングを行う前にunknownを返す。
    const r = compareCompanyNames('日本電気株式会社', 'NEC');
    assert.equal(r.verdict, 'unknown');
    assert.equal(r.confidence, 'none');
    assert.match(r.reasons.join(''), /文字種/);
    assert.match(r.reasons.join(''), /略称/);
  });

  test('文字種が異なる任意の2社 -> unknown(文字種ガード)', () => {
    const r = compareCompanyNames('Sample Trading Co.', '株式会社サンプル商事');
    assert.equal(r.verdict, 'unknown');
    assert.equal(r.confidence, 'none');
    assert.match(r.reasons.join(''), /文字種/);
  });

  test('東京電力 と 東北電力 -> likely_different(共通接尾辞+明確に異なる識別要素)', () => {
    const r = compareCompanyNames('東京電力', '東北電力');
    assert.equal(r.verdict, 'likely_different');
    assert.equal(r.confidence, 'medium');
    assert.match(r.reasons.join(''), /電力/);
  });

  test('文字列が全く重ならない2社(架空の名称、共通トークンなし) -> unknown/low', () => {
    const r = compareCompanyNames('株式会社あいうえお製作所', '株式会社かきくけこ物産');
    assert.equal(r.verdict, 'unknown');
    assert.equal(r.confidence, 'low');
  });

  test('confidenceはverdictと矛盾しない(unknownでhighは返らない)', () => {
    const cases: Array<[string, string]> = [
      ['日本電気株式会社', 'NEC'],
      ['株式会社国税商事', '株式会社国税商事東京支店'],
      ['株式会社あいうえお製作所', '株式会社かきくけこ物産'],
    ];
    for (const [x, y] of cases) {
      const r = compareCompanyNames(x, y);
      assert.equal(r.verdict, 'unknown');
      assert.notEqual(r.confidence, 'high');
      assert.notEqual(r.confidence, 'medium');
    }
  });

  test('応答には常に手法の限界に関するnoteが含まれる', () => {
    const r = compareCompanyNames('日本電気株式会社', 'NEC');
    assert.ok(r.notes.some((n) => n.includes('法人番号での突合')));
  });
});
