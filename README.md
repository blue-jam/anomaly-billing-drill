# anomaly-billing-drill

予期せぬ高額請求（不正請求・システムの過剰課金・詐欺など）に直面したときの「避難訓練」を自動化する
Google Apps Script (GAS) です。月に指定回数、ランダムな日時に訓練用ダミーメールを自分宛に送信します。

## 仕組み

コンテナバインドスクリプトとして、1つの Google スプレッドシートに以下の3シートを持たせます。

| シート名 | 役割 |
| --- | --- |
| `設定` | `TO_EMAIL` / `MONTHLY_COUNT` / `MIN_AMOUNT_JPY` などをキー・値で管理 |
| `メールテンプレート` | 訓練用ダミー文面20件（日本語15・英語5）を `ID`, `Language`, `Subject`, `Body` で保持 |
| `送信ログ` | 送信日時・テンプレートID・金額を記録（送信履歴の可視化用） |

時間主導トリガー（既定: 3時間おき）から `checkAndSend()` が呼ばれ、各トリガー実行を独立したベルヌーイ試行
として扱う定常ポアソン過程で「月間目標送信回数 ÷ 月間トリガー総数」を送信確率として計算し、`Math.random()`
で確率的にメールを送信します。月内の送信済み件数によって確率を調整したり打ち切ったりするハードリミットは
設けていないため、実際の月間送信数は多少ばらつきますが、期待値は `MONTHLY_COUNT` に収束します。

## セットアップ（Google 側）

1. 訓練メールを送りたい Google スプレッドシートを用意する（新規作成でも既存でも可）。
2. スプレッドシートのメニューから **拡張機能 > Apps Script** を開く。
3. このリポジトリの [src/Code.ts](src/Code.ts) の内容を、Apps Script エディタ上のコードとして反映する
   （下記「ローカル開発」の `clasp push` を使うと自動化できます）。
4. Apps Script エディタの関数選択で `setup` を選び、実行する。
   - 初回実行時は権限承認（スプレッドシートの読み書き、メール送信、トリガー管理）が求められるので許可する。
   - `設定` / `メールテンプレート` / `送信ログ` の3シートが作成され、テンプレート20件が投入される。
   - `checkAndSend` を `TRIGGER_INTERVAL_HOURS`（既定3時間）ごとに呼ぶ時間主導トリガーが自動作成される。
5. `設定` シートの各値を必要に応じて編集する。

`setup()` は既にデータが入っているシートを上書きしないため、再実行しても安全です
（トリガーも `checkAndSend` 登録済みなら重複作成しません）。

### 設定できる変数

`設定` シートで編集できる値は以下の通りです（`setup()` 実行時に既定値が投入されます）。

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `TO_EMAIL` | 実行ユーザーのメールアドレス | 訓練メールの送信先。 |
| `MONTHLY_COUNT` | `1` | 月間の目標送信回数。`checkAndSend()` は毎回この値に基づく一定の確率で送信するかを判定するため、実際の月間送信数はハードリミットなくばらつくが期待値はこの回数に収束する。 |
| `MIN_AMOUNT_JPY` | `30000` | 日本語テンプレート使用時の請求額（円）の下限。 |
| `MAX_AMOUNT_JPY` | `100000` | 日本語テンプレート使用時の請求額（円）の上限。 |
| `MIN_AMOUNT_USD` | `200` | 英語テンプレート使用時の請求額（米ドル）の下限。 |
| `MAX_AMOUNT_USD` | `1000` | 英語テンプレート使用時の請求額（米ドル）の上限。 |

このほか、`設定` シートではなく [src/Code.ts](src/Code.ts) 先頭の定数として直接編集する値もあります。

| 定数 | 既定値 | 説明 |
| --- | --- | --- |
| `TRIGGER_INTERVAL_HOURS` | `3` | `checkAndSend()` を呼ぶ時間主導トリガーの実行間隔（時間）。変更した場合は `setup()` を再実行してトリガーを作り直す前に、既存のトリガーを削除する必要がある（実際にインストールされているトリガー間隔とこの定数がずれると確率計算が狂うため）。 |
| `PROMPT_INJECTION_PROBABILITY` | `0.3` | 送信するメール本文の末尾に、プロンプト・インジェクション訓練用の文言（AIアシスタントに誤った助言をさせようとする指示）を付与する確率。 |

## ローカル開発（clasp + pnpm）

Google 公式の CLI [`clasp`](https://github.com/google/clasp) を使い、ローカルでコードを編集して
Apps Script プロジェクトへ push できるようにしています。

### 前提

- Node.js / pnpm がインストール済みであること
- Google アカウントで Apps Script API が有効化されていること
  ([script.google.com/home/usersettings](https://script.google.com/home/usersettings) で ON にする)

### 手順

```bash
# 依存パッケージのインストール
pnpm install

# 型チェック（GAS の型定義 @types/google-apps-script を利用）
pnpm run typecheck

# ユニットテスト（vitest。src/Code.ts を vm 上で実行し、GAS API をフェイクに差し替えてテストする）
pnpm run test

# clasp でログイン（ブラウザで Google 認証）
pnpm run clasp:login
```

次に、対象の Apps Script プロジェクトと紐付けます。

- **新規にスプレッドシート込みで作る場合**
  ```bash
  pnpm run clasp:create
  ```
  実行すると `.clasp.json` が生成されます（`scriptId` が書き込まれます）。

- **既存のスプレッドシートに紐付いた Apps Script を使う場合**
  1. スプレッドシートの **拡張機能 > Apps Script** を開き、
     **プロジェクトの設定** からスクリプト ID をコピーする。
  2. リポジトリ直下に `.clasp.json.example` をコピーして `.clasp.json` を作成し、
     `scriptId` を書き換える。
     ```bash
     cp .clasp.json.example .clasp.json
     ```

`.clasp.json` は環境固有情報（スクリプトID）を含むため `.gitignore` 済みです。コミットしないでください。

```bash
# ローカルの src/ 配下をリモートの Apps Script プロジェクトへ反映
pnpm run clasp:push

# Apps Script エディタをブラウザで開く（setup() の初回実行はここから行う）
pnpm run clasp:open
```

### ディレクトリ構成

```
src/
  Code.ts          # setup() / checkAndSend() を含む本体ロジック（TypeScript）
  appsscript.json  # GAS マニフェスト（タイムゾーン・OAuthスコープ等）
tests/
  code.test.ts     # ユニットテスト本体
  helpers/         # GAS API のフェイク実装、src/Code.ts のロード用ヘルパー
```

`clasp` は push 時に `.ts` を GAS 用 JavaScript へ自動変換します。ロジックは
[src/Code.ts](src/Code.ts) の1ファイルにまとまっており、コピー用に単体の `.gs` として
貼り付けたい場合もこのファイルの内容（`type` / `interface` の型注釈を除く）がそのまま使えます。

## テスト

[src/Code.ts](src/Code.ts) はコンテナバインドスクリプトの制約上、GAS のグローバル関数
（`setup` / `checkAndSend` / 内部ヘルパー）としてそのまま実行される必要があるため、
import/export を持ちません。そのためユニットテストでは、[tests/helpers/load-code.ts](tests/helpers/load-code.ts)
が `src/Code.ts` を esbuild で型除去した上で Node の `vm` コンテキスト上で実行し、
`SpreadsheetApp` / `GmailApp` / `Logger` / `ScriptApp` などの GAS グローバルを
[tests/helpers/gas-fakes.ts](tests/helpers/gas-fakes.ts) のフェイク実装に差し替えてテストします。

```bash
pnpm run test          # 一度だけ実行
pnpm run test:watch    # ウォッチモード
pnpm run typecheck:test # テストコードの型チェック
```

## CI/CD

[.github/workflows/test.yml](.github/workflows/test.yml) が `main` への push・PR で
型チェックとユニットテストを実行します（デプロイの自動化は行っていません。Apps Script への反映は
上記の `pnpm run clasp:push` を手動で実行してください）。GitHub Actions は全てコミットSHA固定
（タグではなくSHA pinning）で参照し、サプライチェーン攻撃のリスクを下げています。

## 依存バージョンについて

`package.json` の devDependencies は「公開から1週間以上経過した安定版」を固定バージョンで指定しています
（サプライチェーン攻撃対策として、リリース直後の版は意図的に避けています）。
更新する際も、`npm view <package> time` 等で公開日を確認してから、1週間以上経過したバージョンを
明示的なバージョン番号で `package.json` に固定してください（`^` や `~` のような範囲指定は使いません）。
