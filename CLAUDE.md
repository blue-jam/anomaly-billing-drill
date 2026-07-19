# CLAUDE.md

このファイルは、このリポジトリのコードを扱う際に Claude Code (claude.ai/code) へガイダンスを提供するものです。

## プロジェクト概要

Google Apps Script (GAS) の「訓練（fire drill）」ツール。偽の異常請求メール（架空の AWS 超過利用
アラート、ドメイン更新の延滞金、不正利用アラート、督促状など）をランダムなタイミングでユーザー自身の
受信トレイに送信し、シンプルなポアソン過程の確率モデルによって月間の目標送信数へ収束させる。`clasp` と
`pnpm` を用いてローカルで開発される単一ファイルのコンテナバインド型スクリプトで、Google スプレッド
シートにデプロイされる。

## コマンド

```bash
pnpm install           # devDependencies をインストール (clasp, typescript, vitest, esbuild 等)
pnpm run typecheck     # src/Code.ts に対して tsc --noEmit を実行
pnpm run typecheck:test # tests/ に対して tsc --noEmit を実行
pnpm run test          # vitest でユニットテストを実行
pnpm run test:watch    # vitest をウォッチモードで実行
pnpm run clasp:login   # Google アカウントで clasp を認証
pnpm run clasp:create  # 新しい紐付き Sheets + Apps Script プロジェクトを作成 (.clasp.json を書き出す)
pnpm run build         # esbuild で src/Code.ts の型を除去し dist/Code.js を生成 (appsscript.json も dist/ へコピー)
pnpm run clasp:push    # build を実行したうえで dist/ を紐付いた Apps Script プロジェクトへ push
pnpm run clasp:open    # Apps Script エディタをブラウザで開く
```

GAS の V8 ランタイムは TypeScript 構文 (`interface`、型注釈等) を解釈できないため、`src/Code.ts` を
そのまま push することはできない。`pnpm run clasp:push` は事前に `pnpm run build`
([scripts/build-gas.js](scripts/build-gas.js)) を実行し、esbuild で型を除去した `dist/Code.js` と
`dist/appsscript.json` を生成する。`clasp` (rootDir: `dist`) はこの `dist/` を push 対象とする。
`dist/` は gitignore 対象のビルド成果物であり、コミットしない。

`tests/` に vitest によるユニットテストがある（`tests/helpers/load-code.ts` が `src/Code.ts` を
esbuild で型除去したうえで Node の `vm` コンテキスト上で実行し、`SpreadsheetApp` / `GmailApp` /
`Logger` / `ScriptApp` などの GAS グローバルを `tests/helpers/gas-fakes.ts` のフェイクに差し替える）。
`src/Code.ts` は GAS の制約上 import/export を持たないため、この vm 実行方式でテストしている。
GAS 実機での動作確認は引き続き、Apps Script エディタ上で `setup()` / `checkAndSend()` を手動実行し、
実行ログと管理対象の3つのシートを確認することで行う。

## アーキテクチャ

- [src/Code.ts](src/Code.ts) — スクリプト全体。2つのエントリーポイントを持つ:
  - `setup()`: 冪等。`設定` (config)、`メールテンプレート` (テンプレート、日本語15件・英語5件の
    計20件をハードコード)、`送信ログ` (送信ログ) の各シートを作成・初期投入し、`checkAndSend()`
    用の時間主導型トリガーが未設置であればインストールする。すでにデータ行があるシートは上書きしない
    ため、再実行しても安全。`メールテンプレート` シートは ID/Language/Subject/Body に加えて
    MinAmount/MaxAmount 列を持ち、テンプレートごとに金額のリアリティに応じた範囲をハードコードして
    いる（例: クラウドストレージ超過は数百〜数千円、督促状は数十万円）。この列が空欄の行は `設定`
    シートの `MIN_AMOUNT_JPY`/`MAX_AMOUNT_JPY`/`MIN_AMOUNT_USD`/`MAX_AMOUNT_USD` をデフォルト範囲
    としてフォールバックする。生成した金額は円は10円単位 (`JPY_ROUND_STEP`)、ドルはセント単位
    (`USD_ROUND_STEP`) に丸める（1円/1セント単位の端数は乱数生成された金額だと見抜かれやすいため）。
  - `checkAndSend()`: 時間主導型トリガーが呼び出す関数。`設定` から `MONTHLY_COUNT` を読み取り、
    各トリガー実行を独立したベルヌーイ試行とみなす定常ポアソン過程として送信確率
    (`MONTHLY_COUNT / (30 * 24 / TRIGGER_INTERVAL_HOURS)`) を計算したうえで、
    `Math.random() < probability` のときのみ送信する。月内の送信済み件数（`送信ログ` から算出、
    ログ出力のみに使用）による打ち切りやハードリミットは設けておらず、実際の月間送信数はばらつくが
    期待値が `MONTHLY_COUNT` に収束する設計。`TRIGGER_INTERVAL_HOURS` (ファイル先頭) は、実際に
    インストールされているトリガーの実行間隔と一致していなければならない。
- [src/appsscript.json](src/appsscript.json) — GAS マニフェスト (タイムゾーン `Asia/Tokyo`、
  最小権限の OAuth スコープ: `spreadsheets.currentonly`, `script.send_mail`, `script.scriptapp`)。
- `.clasp.json` は gitignore 対象（環境固有の scriptId を含む）。`.clasp.json.example` がコピー元
  のテンプレート。
- [.github/workflows/test.yml](.github/workflows/test.yml) は `main` への push と PR で型チェック
  とユニットテストを実行する CI。デプロイの自動化は行っておらず、Apps Script への反映は
  `pnpm run clasp:push` を手動実行する。サプライチェーン対策として、すべての Actions はタグではなく
  コミット SHA でピン留めされている。

## このリポジトリ固有の規約

- devDependencies はサプライチェーン対策として、追加時点で少なくとも1週間以上前にリリースされていた
  厳密バージョン（`^`/`~` なし）に固定する — バージョンを上げる前に `npm view <pkg> time` を確認する
  こと。
- `src/Code.ts` 内の内部ヘルパー関数には末尾アンダースコアを付ける（スクリプトエディタの関数選択
  ピッカーから直接実行することを意図していないことを示す GAS の慣習）。
