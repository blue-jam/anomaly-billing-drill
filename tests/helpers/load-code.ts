import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { transformSync } from 'esbuild';

const CODE_TS_PATH = path.join(__dirname, '..', '..', 'src', 'Code.ts');

// GAS のスクリプトエディタは全関数をグローバルスコープに展開して実行する。
// import/export を持たない src/Code.ts を vm コンテキストで直接実行することで、
// 同じ「トップレベル関数がすべてグローバルに生える」実行モデルを再現する。
// (この devDependency の typescript@7 系はネイティブ移植版の先行プレビューで、
// プログラム的な Compiler API (transpileModule 等) を提供しないため、型除去には
// esbuild を使う。)
export type GasSandbox = Record<string, any>;

let cachedOutput: string | undefined;

function transpiledSource(): string {
  if (cachedOutput === undefined) {
    const source = fs.readFileSync(CODE_TS_PATH, 'utf8');
    const { code } = transformSync(source, {
      loader: 'ts',
      target: 'es2019',
      format: 'cjs',
    });
    cachedOutput = code;
  }
  return cachedOutput;
}

/**
 * src/Code.ts を、与えられた GAS グローバル (SpreadsheetApp 等) を注入した vm コンテキストで実行し、
 * トップレベル関数群を持つサンドボックスを返す。
 *
 * Math / Date はホストのものをそのまま渡す。vm.createContext は新しいレルムの組み込みオブジェクトを
 * 生成するため、そのままだと `vi.spyOn(Math, 'random')` がコード側の Math.random 呼び出しに効かない。
 */
export function loadGasCode(globals: Record<string, unknown>): GasSandbox {
  const sandbox: GasSandbox = {
    Math,
    Date,
    console,
    ...globals,
  };
  vm.createContext(sandbox);
  vm.runInContext(transpiledSource(), sandbox, { filename: 'Code.js' });
  return sandbox;
}
