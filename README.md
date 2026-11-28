# System Atlas

Markdown で業務フローとシステム機能を管理するローカルアプリです。

## 起動

Node.js 24 以降が必要です。Node.js 24.22.3 と pnpm 11.25.0 で動作を確認しています。

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

[http://127.0.0.1:5173/](http://127.0.0.1:5173/) を開きます。既定で `data/` のサンプルを読み込みます。別の設計フォルダを使う場合は、起動前に PowerShell で `$env:ATLAS_DATA_DIR = 'C:\path\to\design'` を設定してください。ファイルを編集したら、画面の「ファイルを再読込」を押します。

## 業務フローを書く

設計フォルダの `業務/` に業務ごとの Markdown、`システム/<システム名>/` に機能ごとの Markdown を置きます。両フォルダの下にはサブフォルダも作れます。

[受注業務のサンプル](data/業務/受注業務.md) のように、見出し「## 業務フロー」の下に `atlas-flow` コードブロックを1件記述します。分岐・合流・ループは `transitions` で定義し、ステップから機能を参照する場合は `featureId` を指定します。

図のステップを選ぶと機能文書が右ペインに表示されます。「この機能を使う業務」の項目を押すと、その業務の該当ステップに移動します。手作業のステップやリンク先が未作成のステップでは右ペインは空欄です。

[在庫引当の機能仕様](data/システム/システムA/在庫管理/在庫引当.md) に、HTTP API、JSON の例、同時実行時のルール、受け入れ例を記載しています。業務フローの「在庫引当」を選ぶと右ペインからも読めます。

## 検証とビルド

```powershell
pnpm validate
pnpm test
pnpm build
pnpm preview
```

`validate` は業務 Markdown の構成と機能リンクの記法を検証します。ビルドを試す場合は、`preview` が表示したローカル URL を開いてください。閲覧時のファイル読込には Node.js が必要です。


## 在庫引当 API の実装サンプル

Atlas とは別の Node.js プロセスで動きます。ローカルの試験用トークンを設定して起動します。

```powershell
$env:INVENTORY_DEMO_TOKEN = 'sample-local'
pnpm sample:inventory
```

別の PowerShell から次の要求を送ると、初回は 201、同じ要求の再送では 200 と同じ引当番号を返します。

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:5188/api/inventory/reservations' -Headers @{Authorization='Bearer sample-local'} -ContentType 'application/json' -Body '{"orderLineId":"OL-1001","productCode":"SKU-042","quantity":5}'
```

デモ利用者が所有する明細は OL-1001（5個）と OL-1002（4個）です。どちらも商品 SKU-042 を使い、初期在庫は5個です。在庫と引当記録はサンプルサーバーの再起動で初期化されます。

## システムAと倉庫システムBの連携

「受注業務」で出荷指示を選ぶと、A から B への出荷依頼を確認できます。受付後に倉庫で出荷し、B が A に出荷結果を通知する流れです。各機能文書の「## 呼び出す機能」には相手の文書への相対リンクを箇条書きで記載します。右ペインから呼び出し先を開くと「この機能を呼び出す機能」で利用元へ戻れます。業務内の前後関係と機能間の呼び出しは別々に記述します。

出荷連携の実装例は `samples/shipping/` にあります。`node --test tests/shipping.test.ts` で在庫引当から出荷結果反映までを実行できます。A と B の状態を個別にメモリに持ち、プロセス内の非同期関数呼び出しでメッセージを受け渡します。

## atlas-flow

受注業務と出荷依頼受付では、Markdown の `atlas-flow` ブロックをカード式の図として表示します。業務では「## 業務フロー」、機能では「## 機能フロー」に記述します。

```yaml
steps:
  - id: send
    label: 倉庫に出荷を依頼
    featureId: shipping.request
  - id: receive
    label: 倉庫で依頼を受け付ける
    featureId: warehouse.accept-shipment
transitions:
  - from: send
    to: receive
    label: 出荷依頼
```

`type: decision` を付けると分岐カードになります。各ステップの `featureId` は任意で、機能 Markdown の先頭にある YAML の `id` を参照します。カードには同じメタデータの `name` と `system` を表示します。


## データ定義と CRUD

データの定義は `data/データ/` に置きます。Markdown 冒頭の YAML に `id`、`name`、所有システム `system` を指定します。`representations` の各 `fields` では論理項目名をDB列名または JSON Pointer に対応付けます。

機能 Markdown の `atlas-crud` ブロックに `dataId`、`operation`（`create`、`read`、`update`、`delete`）、任意の `note` をリストで記載します。「データ」ページの逆引きはこの記述から生成します。`pnpm validate` でデータIDと記法を検証できます。

- [出荷依頼のデータ定義](data/データ/システムA/出荷依頼.md)
- [出荷結果反映の CRUD](data/システム/システムA/出荷管理/出荷結果反映.md)

データ定義の冒頭に `fields` を追加すると、データページに論理項目の一覧が表示されます。`type` は論理型を表す文字列で、`note` は任意の備考です。項目名は `representations` の対応表と揃えて記述します。

```yaml
fields:
  trackingNumber:
    type: string | null
    note: 出荷結果が確定するまで未設定
```

機能の判定条件と処理順は「## 機能フロー」の `atlas-flow` に記述します。判定は `type: decision`、判定結果は遷移の `label`、成功やエラーは終端ステップで表します。入出力の形式や受け入れ例は対応する見出しに記述します。

機能フローのステップに `implementation: /samples/inventory/reserve.ts` を指定すると、カードを選んだときに右ペインにソースへのリンクを表示します。リンク先にはサーバーで公開しているサンプルやテストの TypeScript パスを指定します。
