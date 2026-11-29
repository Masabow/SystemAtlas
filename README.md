# System Atlas

Markdown で業務フローとシステム機能を管理するローカルアプリです。

## 起動

Node.js 24 以降が必要です。Node.js に付属する npm を使います。

```powershell
npm ci
```

| コマンド | 設計フォルダ | ローカル URL の既定値 |
| --- | --- | --- |
| `npm run dev` | `example_data/` | [http://127.0.0.1:5173/](http://127.0.0.1:5173/) |
| `npm start` | `data/` | [http://127.0.0.1:4173/](http://127.0.0.1:4173/) |

`npm start` は起動前にビルドします。`data/` は空の状態から始まり、Atlas で項目を追加するとファイルが作られます。どちらのコマンドでも、別の設計フォルダを使うには起動前に PowerShell で `$env:ATLAS_DATA_DIR = 'C:\path\to\design'` を設定してください。

設計フォルダの Markdown を保存すると、開いている Atlas の画面に通常2秒ほどで反映されます。「ファイルを再読込」を押すとすぐに読み込めます。

## Atlas で Markdown を編集する

機能詳細やデータ定義で「Markdown を編集」、業務画面では「業務フローを編集」を押します。本文のほか、冒頭の YAML や `atlas-flow` などのブロックも編集できます。「保存」を押すと設計フォルダの元ファイルに書き込み、画面を更新します。

編集を始めた後に同じファイルが更新されると、保存時に競合が表示され、編集中の内容が残ります。

## 業務・システム・機能・データを追加・削除する

各タブの「追加」ボタンから名前を入力します。機能とデータはシステムを選び、参照に使う ID を入力します。業務・機能・データは Markdown のひな形が作られるので、追加後に画面から編集できます。

「削除」した項目は設計フォルダの `.atlas-archive/` に移動します。復元するには、画面に表示された退避先から元の相対パスへ戻してください。機能やデータへの参照が残っている場合は、対応する文書で参照を更新してください。システムの削除は、その機能とデータを削除してから行います。

## 業務フローを書く

設計フォルダの `業務/` に業務ごとの Markdown、`システム/<システム名>/` に機能ごとの Markdown を置きます。両フォルダの下にはサブフォルダも作れます。

[受注業務のサンプル](example_data/業務/受注業務.md) のように、見出し「## 業務フロー」の下に `atlas-flow` コードブロックを1件記述します。分岐・合流・ループは `transitions` で定義し、ステップから機能を参照する場合は `featureId` を指定します。

図のステップを選ぶと機能文書が右ペインに表示されます。「この機能を使う業務」の項目を押すと、その業務の該当ステップに移動します。手作業のステップやリンク先が未作成のステップでは右ペインは空欄です。

[在庫引当の機能仕様](example_data/システム/システムA/在庫管理/在庫引当.md) に、HTTP API、JSON の例、同時実行時のルール、受け入れ例を記載しています。業務フローの「在庫引当」を選ぶと右ペインからも読めます。

## 検証とビルド

```powershell
npm run validate
npm test
npm run build
npm run preview
```

`validate` は既定で `data/` の設計定義を検証します。サンプルを検証する場合は `ATLAS_DATA_DIR` に `example_data` を指定します。`preview` はビルド済みの画面と `data/` を使います。


## 在庫引当 API の実装サンプル

Atlas とは別の Node.js プロセスで動きます。ローカルの試験用トークンを設定して起動します。

```powershell
$env:INVENTORY_DEMO_TOKEN = 'sample-local'
npm run sample:inventory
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

データの定義は設計フォルダの `データ/` に置きます。Markdown 冒頭の YAML に `id`、`name`、所有システム `system` を指定します。`representations` の各 `fields` では論理項目名をDB列名または JSON Pointer に対応付けます。

機能 Markdown の `atlas-crud` ブロックに `dataId`、`operation`（`create`、`read`、`update`、`delete`）、任意の `note` をリストで記載します。「データ」ページの逆引きはこの記述から生成します。`npm run validate` でデータIDと記法を検証できます。

- [出荷依頼のデータ定義](example_data/データ/システムA/出荷依頼.md)
- [出荷結果反映の CRUD](example_data/システム/システムA/出荷管理/出荷結果反映.md)

データ定義の冒頭に `fields` を追加すると、データページに論理項目の一覧が表示されます。`type` は論理型を表す文字列で、`note` は任意の備考です。項目名は `representations` の対応表と揃えて記述します。

```yaml
fields:
  trackingNumber:
    type: string | null
    note: 出荷結果が確定するまで未設定
```

機能の判定条件と処理順は「## 機能フロー」の `atlas-flow` に記述します。判定は `type: decision`、判定結果は遷移の `label`、成功やエラーは終端ステップで表します。入出力の形式や受け入れ例は対応する見出しに記述します。

## 実装・テストを VS Code で開く

機能文書から `samples/` や `tests/` の TypeScript ファイルへリンクすると、Atlas の画面からローカルの VS Code で開けます。リンク先に `#L6` のような指定を付けると、その行に移動します。

```markdown
- [accept](../../../../samples/shipping/system-b.ts#L6)
- [出荷依頼と結果通知の往復](../../../../tests/shipping.test.ts#L7)
```

フローのステップに `implementation: /samples/inventory/reserve.ts#L29` を指定すると、カードを選んだときに右ペインに同じ形式のリンクが表示されます。行番号は省略できます。ブラウザーに確認が出たら VS Code を開く操作を許可してください。
