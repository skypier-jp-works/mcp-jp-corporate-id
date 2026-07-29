# mcp-jp-corporate-id

[English README is here](README.md)

日本の**法人番号**・**適格請求書発行事業者の登録番号(インボイス登録番号)**を検証・正規化し、
法人名の表記ゆれを吸収して名寄せする [MCP](https://modelcontextprotocol.io)(Model Context Protocol)サーバーです。

インターネット接続は一切使いません(v1では外部APIを呼び出しません)。すべての判定はコード内に埋め込んだ算式・辞書データのみで行います。

## 最重要の注意事項(必ずお読みください)

- **本ツールは番号・名称の「形式」のみを検証します。法人が実在するかどうか、インボイス登録が有効かどうかは一切保証しません。**
  実在確認・登録状況の確認は、必ず国税庁の公式サイトで行ってください。
  - [国税庁法人番号公表サイト](https://www.houjin-bangou.nta.go.jp/)
  - [国税庁インボイス制度適格請求書発行事業者公表サイト](https://www.invoice-kohyo.nta.go.jp/)
- **個人番号(マイナンバー)は絶対に入力しないでください。** 会社法人等番号(12桁)と個人番号(12桁)は桁数が同じであり、本ツールは番号の種別(法人向けか個人向けか)を判定できません。`calculate_check_digit` は呼び出すたびにこの注意を応答に含めます。
- 本サーバーはリクエストの入力値をログに出力しません。また、桁数不正などのエラーメッセージにも受け取った番号そのものは含めません。

## できること(7つのツール)

| ツール名 | 説明 |
| --- | --- |
| `validate_corporate_number` | 法人番号(13桁)の検査用数字(チェックデジット)を検証する |
| `calculate_check_digit` | 会社法人等番号(12桁)から検査用数字を計算し、法人番号(13桁)を算出する |
| `validate_invoice_number` | インボイス登録番号("T"+13桁)を検証する |
| `parse_corporate_number` | 法人番号の構造(区分・登記所コード・組織区分・一連番号)を解析する |
| `normalize_company_name` | 法人名の表記(株式会社/(株)/㈱等、前株・後株、旧字体)を正規化する |
| `generate_matching_key` | 法人名から名寄せ用の正規化キーを生成する |
| `compare_company_names` | 2つの法人名が同一法人を指す可能性を判定する(断定できない場合は"unknown") |

すべてのツールの応答には、判定の根拠にした一次資料(`sources`)を含みます。

### 1. validate_corporate_number

法人番号13桁の検査用数字が正しいかを検証します。全角数字・ハイフン・空白を含む入力も正規化して受け付けます。桁数が13桁でない、または検査用数字が誤っている場合も、例外ではなく `valid: false` として結果を返します。

### 2. calculate_check_digit

会社法人等番号(12桁、法務局の登記情報に基づく番号)から検査用数字を計算し、13桁の法人番号を算出します。正規化後にちょうど12桁の数字でない場合はエラーになります(桁を推測で補うことはしません)。

**注意**: 12桁の数字は会社法人等番号だけでなく個人番号(マイナンバー)とも桁数が同じです。応答には毎回、個人番号を入力しないよう注意する `caution` フィールドが含まれます。また、登記所コードが一次資料で確認した典型的な範囲(0100〜5000)外の場合は `note` にその旨が付きます。

### 3. validate_invoice_number

適格請求書発行事業者の登録番号("T"+数字13桁)を検証します。

- 法人が保有する登録番号("T"+法人番号)は、検査用数字による数学的な検証まで行い、法人番号としての算式に一致すれば `entityType: "corporate"` を返します。
- 個人事業者・人格のない社団等が保有する登録番号は、マイナンバーとも法人番号とも重複しない国税庁独自の13桁の番号です。**この番号の検査用数字の算出方法は、調査した一次資料の範囲では公表を確認できませんでした。** そのため、法人番号としての算式に一致しない場合は `entityType: "individual_or_other"` として、形式(T+13桁の数字であること)のみを検証し、数学的な検証はできない旨を明示します。
- "T"+13桁の数字という形式そのものを満たさない場合は `formatValid: false` を返します(例外にはしません)。

### 4. parse_corporate_number

法人番号(13桁)の検査用数字を検証した上で、基礎番号12桁の構造を解析します。

- `category`: `national_organ_legislative`(国の機関・立法)/ `national_organ_administrative`(行政)/ `national_organ_judicial`(司法)/ `local_government`(地方公共団体)/ `registered_corporation`(設立登記法人)/ `unregistered_corporation_or_unincorporated_association`(設立登記のない法人・人格のない社団等)/ `unused_range`(未使用領域)
- `registered_corporation` の場合は `registryOfficeCode`(登記所コード4桁)・`organizationTypeCode`(組織区分の生の2桁)・`serialNumber`(一連番号6桁)を返します。
- **組織区分(2桁)の数字と法人の種類(株式会社・合同会社等)の対応表は、商業登記規則等の条文を確認した範囲では数字コードとして明記されておらず確認できませんでした。** そのため組織区分は生の数字のみを返し、法人種別のラベル付けはしません(下記「未検証・確認できなかった事項」参照)。

### 5. normalize_company_name

法人名の表記ゆれを統一し、法人格を除いた「本体名」を分離して返します。

- 株式会社/(株)/（株）/㈱ など、主要な法人格の略記を相互変換します。
- 前株(株式会社○○)・後株(○○株式会社)の位置を判定します。
- 全角/半角、主要な旧字体・異体字(髙→高、﨑→崎 等)を統一します。

**辞書の限界**: 対応する法人格・異体字は主要なものに限定しています。日本のすべての法人格・表記ゆれを網羅するものではなく、辞書にない表記は認識されず本体名にそのまま残ります。

### 6. generate_matching_key

`normalize_company_name` を内部で使い、本体名から空白等を取り除いた名寄せ用のキーを生成します。

### 7. compare_company_names

2つの法人名を正規化した上で比較し、同一法人を指す可能性を `verdict`(`likely_same` / `likely_different` / `unknown`)・`confidence`・判定理由とともに返します。

**設計方針**: 誤判定(同一法人でないものを同一と判定する、あるいはその逆)の実務上の影響は大きいため、機械的に断定できない場合は必ず `unknown` を返し、推測による断定はしません。本ツールは文字列の表記正規化に基づく機械的な比較のみを行うものであり、英語表記・略称・通称など文字列として大きく異なる別表記が同一法人を指すかどうかの意味的な判断はできません。

## 出典(一次資料)

番号の検証ロジックは記憶に頼らず、以下の一次資料を実際に取得・確認した上で実装しています(最終確認日: 2026-07-29)。

- 検査用数字(チェックデジット)の算式: 国税庁法人番号公表サイト「チェックデジットの計算」
  https://www.houjin-bangou.nta.go.jp/documents/checkdigit.pdf
- 法人番号(13桁)の構成: 国税庁法人番号公表サイト「法人番号の構成」
  https://www.houjin-bangou.nta.go.jp/documents/houjinbangounokousei.pdf
- 法人番号制度の概要(指定対象者、国の機関・地方公共団体・設立登記法人の区分等):
  国税庁法人番号管理室「法人番号について」(令和8年6月版)
  https://www.houjin-bangou.nta.go.jp/setsumei/pamphlet/images/houjinbangou_gaiyou.pdf
- 行政手続における特定の個人を識別するための番号の利用等に関する法律 第39条:
  https://laws.e-gov.go.jp/law/425AC0000000027
- 同施行令(平成26年政令第155号) 第35条(法人番号の構成)・第36条(国の機関の指定単位):
  https://laws.e-gov.go.jp/law/426CO0000000155
- 法人番号の指定等に関する省令(平成26年財務省令第70号) 第2条(検査用数字の算式)・第3条(設立登記法人以外の基礎番号):
  https://laws.e-gov.go.jp/law/426M60000040070
- 商業登記規則(昭和39年法務省令第23号) 第1条の2(会社法人等番号の記録):
  https://laws.e-gov.go.jp/law/339M50000010023
- インボイス登録番号の構成: 国税庁インボイス制度適格請求書発行事業者公表サイト「登録番号とは」
  https://www.invoice-kohyo.nta.go.jp/about-toroku/index.html

### 未検証・確認できなかった事項(正直な申告)

- **会社法人等番号の「組織区分」(2桁)の具体的な数字と法人の種類(株式会社・合同会社等)との対応表**は確認できていません。商業登記規則第1条の2は「株式会社」「合名・合資・合同会社及び外国会社」「商号使用者等」という3区分を定めていますが、これに対応する具体的な2桁の数字コードは、確認した条文上には明記されておらず、インターネット上の二次資料(ブログ等)でも情報源によって内容が食い違っていました。このため `parse_corporate_number` は組織区分の生の数字のみを返し、法人種別のラベル付けはしていません。
- **地方公共団体の区分("20"/"30")が具体的に都道府県・市町村のいずれを指すか**は確認できていません。
- **インボイス登録番号のうち、個人事業者・人格のない社団等に割り当てられる13桁の番号の検査用数字の算出方法**は、公表を確認できませんでした。このため、この区分の番号については形式検証のみを行い、数学的な検証はしていません。
- 法人格表記の辞書・旧字体異体字の対応表は、法令上の網羅的な定義ではなく、実務上よく見られる表記を独自に収集したものです。

## セットアップ

### 1. 必要なソフト

- [Node.js](https://nodejs.org/)(LTS版推奨)

```bash
node --version
```

### 2. 依存パッケージのインストール

```bash
npm install
```

### 3. ビルド

```bash
npm run build
```

成功すると `build/` フォルダの中に `index.js` が作られます。

## Claude Desktop から使う

Claude Desktop の設定ファイル(`claude_desktop_config.json`)に、以下のように追記してください。

```json
{
  "mcpServers": {
    "jp-corporate-id": {
      "command": "node",
      "args": ["/絶対パス/mcp-jp-corporate-id/build/index.js"]
    }
  }
}
```

設定ファイルの場所:

- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`

設定後、Claude Desktop を再起動すると、`validate_corporate_number` などのツールが使えるようになります。

## テストの実行

```bash
npm test
```

すべて `✔`(成功)になれば正常です。

## フォルダ構成

```
mcp-jp-corporate-id/
├── src/
│   ├── sources.ts          … 一次資料の出典一覧
│   ├── errors.ts            … 共通のバリデーションエラークラス
│   ├── normalize.ts         … 全角/半角・ハイフン等の入力正規化
│   ├── checkDigit.ts        … 検査用数字(チェックデジット)の算式
│   ├── corporateNumber.ts   … 基礎番号12桁の構造解析
│   ├── corporateIdCalc.ts   … ツール1〜4の計算ロジック本体
│   ├── companyNameData.ts   … 法人格表記辞書・旧字体対応表
│   ├── companyName.ts       … ツール5〜7の正規化・比較ロジック本体
│   └── index.ts             … MCPサーバー本体(7つのツールを公開)
├── tests/                   … 自動テスト(node:test)
├── package.json
├── tsconfig.json
├── LICENSE
├── README.md                … 英語版
└── README.ja.md             … このファイル
```

## 関連ツール

同じ作者による関連ツールです。あわせてどうぞ。

- [mcp-jp-paid-leave](https://github.com/skypier-jp-works/mcp-jp-paid-leave) — 日本の労働基準法に基づく年次有給休暇を計算するMCPサーバー

## ライセンス

[MIT](LICENSE)
