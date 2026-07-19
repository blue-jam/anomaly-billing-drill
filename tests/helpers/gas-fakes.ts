/**
 * src/Code.ts が使う GAS API のごく一部だけを再現したテスト用のフェイク実装。
 * 実際の Range オブジェクトの完全な互換は目指さず、Code.ts が実際に呼び出す
 * メソッド（getValues/setValues/appendRow など）のみをサポートする。
 */

export interface FakeSheet {
  getLastRow(): number;
  getRange(row: number, col: number, numRows?: number, numCols?: number): FakeRange;
  appendRow(row: unknown[]): void;
  autoResizeColumns(...args: unknown[]): FakeSheet;
  setColumnWidths(...args: unknown[]): FakeSheet;
  setColumnWidth(...args: unknown[]): FakeSheet;
  rows(): unknown[][];
}

export interface FakeRange {
  getValues(): unknown[][];
  setValues(values: unknown[][]): FakeRange;
  setFontWeight(...args: unknown[]): FakeRange;
}

export function createFakeSheet(initialRows: unknown[][] = []): FakeSheet {
  const rows: unknown[][] = initialRows.map((row) => [...row]);

  const getRange = (row: number, col: number, numRows = 1, numCols = 1): FakeRange => {
    const range: FakeRange = {
      getValues: () => {
        const out: unknown[][] = [];
        for (let r = 0; r < numRows; r++) {
          const existing = rows[row - 1 + r] ?? [];
          const line: unknown[] = [];
          for (let c = 0; c < numCols; c++) {
            line.push(existing[col - 1 + c] ?? '');
          }
          out.push(line);
        }
        return out;
      },
      setValues: (values: unknown[][]) => {
        values.forEach((line, r) => {
          const rowIndex = row - 1 + r;
          while (rows.length <= rowIndex) {
            rows.push([]);
          }
          line.forEach((value, c) => {
            rows[rowIndex][col - 1 + c] = value;
          });
        });
        return range;
      },
      setFontWeight: () => range,
    };
    return range;
  };

  const sheet: FakeSheet = {
    getLastRow: () => rows.length,
    getRange,
    appendRow: (row: unknown[]) => {
      rows.push([...row]);
    },
    autoResizeColumns: () => sheet,
    setColumnWidths: () => sheet,
    setColumnWidth: () => sheet,
    rows: () => rows,
  };
  return sheet;
}

export interface FakeSpreadsheet {
  getSheetByName(name: string): FakeSheet | null;
  insertSheet(name: string): FakeSheet;
  sheets(): Record<string, FakeSheet>;
}

export function createFakeSpreadsheet(initialSheets: Record<string, FakeSheet> = {}): FakeSpreadsheet {
  const store: Record<string, FakeSheet> = { ...initialSheets };
  return {
    getSheetByName: (name: string) => store[name] ?? null,
    insertSheet: (name: string) => {
      const sheet = createFakeSheet([]);
      store[name] = sheet;
      return sheet;
    },
    sheets: () => store,
  };
}

export function createFakeLogger(): { log: (...args: unknown[]) => void; logs: string[] } {
  const logs: string[] = [];
  return {
    log: (...args: unknown[]) => {
      logs.push(args.map((a) => String(a)).join(' '));
    },
    logs,
  };
}

export interface FakeSentEmail {
  to: string;
  subject: string;
  body: string;
}

export function createFakeGmailApp(): { sendEmail: (to: string, subject: string, body: string) => void; sentEmails: FakeSentEmail[] } {
  const sentEmails: FakeSentEmail[] = [];
  return {
    sendEmail: (to: string, subject: string, body: string) => {
      sentEmails.push({ to, subject, body });
    },
    sentEmails,
  };
}

export function createFakeSession(email: string): { getActiveUser: () => { getEmail: () => string } } {
  return {
    getActiveUser: () => ({ getEmail: () => email }),
  };
}

export interface FakeCreatedTrigger {
  handler: string;
  everyHours?: number;
}

export function createFakeScriptApp(existingHandlerFunctions: string[] = []): {
  getProjectTriggers: () => { getHandlerFunction: () => string }[];
  newTrigger: (handler: string) => { timeBased: () => { everyHours: (n: number) => { create: () => void } } };
  createdTriggers: FakeCreatedTrigger[];
} {
  const handlers: string[] = [...existingHandlerFunctions];
  const createdTriggers: FakeCreatedTrigger[] = [];
  return {
    // 実際の ScriptApp と同様、newTrigger().create() で作成したトリガーも反映する。
    getProjectTriggers: () => handlers.map((h) => ({ getHandlerFunction: () => h })),
    newTrigger: (handler: string) => ({
      timeBased: () => ({
        everyHours: (n: number) => ({
          create: () => {
            handlers.push(handler);
            createdTriggers.push({ handler, everyHours: n });
          },
        }),
      }),
    }),
    createdTriggers,
  };
}
