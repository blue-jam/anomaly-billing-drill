import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeGmailApp,
  createFakeLogger,
  createFakeScriptApp,
  createFakeSession,
  createFakeSheet,
  createFakeSpreadsheet,
} from './helpers/gas-fakes';
import { loadGasCode } from './helpers/load-code';

const SHEET_CONFIG = '設定';
const SHEET_TEMPLATE = 'メールテンプレート';
const SHEET_LOG = '送信ログ';

function configRows(overrides: Partial<Record<string, string | number>> = {}) {
  const defaults: Record<string, string | number> = {
    TO_EMAIL: 'me@example.com',
    MONTHLY_COUNT: 1,
    MIN_AMOUNT_JPY: 30000,
    MAX_AMOUNT_JPY: 100000,
    MIN_AMOUNT_USD: 200,
    MAX_AMOUNT_USD: 1000,
  };
  const merged = { ...defaults, ...overrides };
  return [['Key', 'Value'], ...Object.entries(merged)];
}

describe('computeSendProbability_', () => {
  it('月間目標送信回数 / 月間トリガー総数 を返す', () => {
    const sandbox = loadGasCode({});
    // TRIGGER_INTERVAL_HOURS = 3 => 1日あたり8回、月間トリガー総数は 240 回。
    const probability = sandbox.computeSendProbability_(5);
    expect(probability).toBeCloseTo(5 / 240, 10);
  });

  it('確率は 1 を超えない（月間目標が月間トリガー総数を上回る場合）', () => {
    const sandbox = loadGasCode({});
    const probability = sandbox.computeSendProbability_(10000);
    expect(probability).toBe(1);
  });

  it('確率は 0 未満にならない', () => {
    const sandbox = loadGasCode({});
    const probability = sandbox.computeSendProbability_(-5);
    expect(probability).toBe(0);
  });
});

describe('formatWithCommas_', () => {
  it('3桁区切りのカンマを挿入する', () => {
    const sandbox = loadGasCode({});
    expect(sandbox.formatWithCommas_(1234567)).toBe('1,234,567');
    expect(sandbox.formatWithCommas_(999)).toBe('999');
    expect(sandbox.formatWithCommas_(1000)).toBe('1,000');
  });

  it('小数点以下が1桁の場合は0を補って2桁にする', () => {
    const sandbox = loadGasCode({});
    expect(sandbox.formatWithCommas_(1234.5)).toBe('1,234.50');
  });

  it('小数点以下が既に2桁の場合はそのまま', () => {
    const sandbox = loadGasCode({});
    expect(sandbox.formatWithCommas_(1234.56)).toBe('1,234.56');
  });
});

describe('randomAmount_', () => {
  it('Math.random() = 0 のとき min を返す', () => {
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(sandbox.randomAmount_(100, 200, 10)).toBe(100);
    vi.restoreAllMocks();
  });

  it('指定した step（10円単位）に丸める', () => {
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0.125);
    // raw = 0 + 0.125 * (100 - 0) = 12.5 => round(12.5 / 10) * 10 = 10
    expect(sandbox.randomAmount_(0, 100, 10)).toBe(10);
    vi.restoreAllMocks();
  });

  it('小数の step（セント単位）にも丸められる', () => {
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0.125);
    // raw = 0 + 0.125 * (1 - 0) = 0.125 => round(0.125 / 0.01) * 0.01 = 0.13
    expect(sandbox.randomAmount_(0, 1, 0.01)).toBe(0.13);
    vi.restoreAllMocks();
  });

  it('返り値は min 以上 max 以下の範囲に収まる', () => {
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0.999999);
    const amount = sandbox.randomAmount_(200, 1000, 0.01);
    expect(amount).toBeGreaterThanOrEqual(200);
    expect(amount).toBeLessThanOrEqual(1000);
    vi.restoreAllMocks();
  });
});

describe('countSentThisMonth_', () => {
  it('送信ログシートが存在しない場合は0を返す', () => {
    const ss = createFakeSpreadsheet({});
    const sandbox = loadGasCode({});
    expect(sandbox.countSentThisMonth_(ss, new Date(2026, 6, 15))).toBe(0);
  });

  it('見出し行のみ（データなし）の場合は0を返す', () => {
    const ss = createFakeSpreadsheet({ [SHEET_LOG]: createFakeSheet([['Timestamp', 'TemplateID', 'Amount']]) });
    const sandbox = loadGasCode({});
    expect(sandbox.countSentThisMonth_(ss, new Date(2026, 6, 15))).toBe(0);
  });

  it('対象年月のログのみをカウントする', () => {
    const logSheet = createFakeSheet([
      ['Timestamp', 'TemplateID', 'Amount'],
      ['2026-07-01T00:00:00', 'T01', 50000],
      ['2026-07-15T00:00:00', 'T02', 60000],
      ['2026-06-30T23:59:59', 'T03', 70000], // 前月分なので対象外
      ['2026-08-01T00:00:00', 'T04', 80000], // 翌月分なので対象外
    ]);
    const ss = createFakeSpreadsheet({ [SHEET_LOG]: logSheet });
    const sandbox = loadGasCode({});
    expect(sandbox.countSentThisMonth_(ss, new Date(2026, 6, 20))).toBe(2);
  });
});

describe('loadConfig_', () => {
  it('設定シートの値をパースする', () => {
    const ss = createFakeSpreadsheet({ [SHEET_CONFIG]: createFakeSheet(configRows()) });
    const sandbox = loadGasCode({});
    const config = sandbox.loadConfig_(ss);
    expect(config).toEqual({
      TO_EMAIL: 'me@example.com',
      MONTHLY_COUNT: 1,
      MIN_AMOUNT_JPY: 30000,
      MAX_AMOUNT_JPY: 100000,
      MIN_AMOUNT_USD: 200,
      MAX_AMOUNT_USD: 1000,
    });
  });

  it('設定シートが存在しない場合はエラーを投げる', () => {
    const ss = createFakeSpreadsheet({});
    const sandbox = loadGasCode({});
    expect(() => sandbox.loadConfig_(ss)).toThrow(/設定/);
  });

  it('TO_EMAIL が空の場合はエラーを投げる', () => {
    const ss = createFakeSpreadsheet({ [SHEET_CONFIG]: createFakeSheet(configRows({ TO_EMAIL: '' })) });
    const sandbox = loadGasCode({});
    expect(() => sandbox.loadConfig_(ss)).toThrow(/TO_EMAIL/);
  });
});

describe('pickRandomTemplate_', () => {
  const rows = [
    ['ID', 'Language', 'Subject', 'Body', 'MinAmount', 'MaxAmount'],
    ['T01', 'ja', '件名1', '本文1', 30000, 100000],
    ['T16', 'en', 'Subject16', 'Body16', 200, 1000],
    ['T99', 'xx', '件名99', '本文99'], // 未知の言語値・MinAmount/MaxAmount 未設定
  ];

  it('Math.random() に応じたインデックスのテンプレートを返す', () => {
    const ss = createFakeSpreadsheet({ [SHEET_TEMPLATE]: createFakeSheet(rows) });
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(sandbox.pickRandomTemplate_(ss)).toEqual({
      id: 'T01',
      language: 'ja',
      subject: '件名1',
      body: '本文1',
      minAmount: 30000,
      maxAmount: 100000,
    });
    vi.restoreAllMocks();
  });

  it('language が "en" 以外の値は ja として扱う', () => {
    const ss = createFakeSpreadsheet({ [SHEET_TEMPLATE]: createFakeSheet(rows) });
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    expect(sandbox.pickRandomTemplate_(ss).language).toBe('ja');
    vi.restoreAllMocks();
  });

  it('MinAmount/MaxAmount が未設定の行は null を返す（呼び出し側で設定シートの値にフォールバックする）', () => {
    const ss = createFakeSpreadsheet({ [SHEET_TEMPLATE]: createFakeSheet(rows) });
    const sandbox = loadGasCode({});
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // T99 行を選ばせる
    const template = sandbox.pickRandomTemplate_(ss);
    expect(template.minAmount).toBeNull();
    expect(template.maxAmount).toBeNull();
    vi.restoreAllMocks();
  });

  it('テンプレートシートが空の場合はエラーを投げる', () => {
    const ss = createFakeSpreadsheet({ [SHEET_TEMPLATE]: createFakeSheet([['ID', 'Language', 'Subject', 'Body', 'MinAmount', 'MaxAmount']]) });
    const sandbox = loadGasCode({});
    expect(() => sandbox.pickRandomTemplate_(ss)).toThrow(/メールテンプレート/);
  });
});

describe('checkAndSend', () => {
  function buildSandbox(options: { monthlyCount: number; sentThisMonth: number; randomValue: number }) {
    const logRows: unknown[][] = [['Timestamp', 'TemplateID', 'Amount']];
    for (let i = 0; i < options.sentThisMonth; i++) {
      logRows.push(['2026-07-05T00:00:00', 'T01', 50000]);
    }
    const ss = createFakeSpreadsheet({
      [SHEET_CONFIG]: createFakeSheet(configRows({ MONTHLY_COUNT: options.monthlyCount })),
      [SHEET_TEMPLATE]: createFakeSheet([
        ['ID', 'Language', 'Subject', 'Body'],
        ['T01', 'ja', '件名 {AMOUNT_JPY}円', '本文 {AMOUNT_JPY}円'],
      ]),
      [SHEET_LOG]: createFakeSheet(logRows),
    });
    const gmailApp = createFakeGmailApp();
    const logger = createFakeLogger();
    vi.spyOn(Math, 'random').mockReturnValue(options.randomValue);
    const sandbox = loadGasCode({
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      GmailApp: gmailApp,
      Logger: logger,
    });
    return { sandbox, ss, gmailApp, logger };
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    // checkAndSend() 内部の new Date() を月央の固定日時にする。
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 6, 15));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('月間目標に既に到達していてもハードリミットはなく、確率チェックを満たせば送信する', () => {
    const { sandbox, gmailApp } = buildSandbox({ monthlyCount: 1, sentThisMonth: 1, randomValue: 0 });
    sandbox.checkAndSend();
    expect(gmailApp.sentEmails).toHaveLength(1);
  });

  it('確率チェックを満たす場合は送信し、送信ログに追記する', () => {
    const { sandbox, gmailApp, ss } = buildSandbox({ monthlyCount: 1, sentThisMonth: 0, randomValue: 0 });
    sandbox.checkAndSend();
    expect(gmailApp.sentEmails).toHaveLength(1);
    expect(gmailApp.sentEmails[0].to).toBe('me@example.com');
    expect(gmailApp.sentEmails[0].subject).toContain('円');
    expect(gmailApp.sentEmails[0].subject).not.toContain('{AMOUNT_JPY}');

    const logRows = ss.getSheetByName(SHEET_LOG)!.rows();
    expect(logRows).toHaveLength(2); // 見出し + 追記した1行
    expect(logRows[1][1]).toBe('T01');
  });

  it('確率チェックを満たさない場合は送信しない', () => {
    const { sandbox, gmailApp } = buildSandbox({ monthlyCount: 1, sentThisMonth: 0, randomValue: 0.999999 });
    sandbox.checkAndSend();
    expect(gmailApp.sentEmails).toHaveLength(0);
  });
});

describe('setup', () => {
  it('空のスプレッドシートに3シートとトリガーを作成する', () => {
    const ss = createFakeSpreadsheet({});
    const scriptApp = createFakeScriptApp([]);
    const sandbox = loadGasCode({
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      Session: createFakeSession('me@example.com'),
      ScriptApp: scriptApp,
      Logger: createFakeLogger(),
    });

    sandbox.setup();

    expect(ss.getSheetByName(SHEET_CONFIG)!.getLastRow()).toBe(7); // 見出し + 6設定項目
    expect(ss.getSheetByName(SHEET_TEMPLATE)!.getLastRow()).toBe(21); // 見出し + 20テンプレート
    expect(ss.getSheetByName(SHEET_LOG)!.getLastRow()).toBe(1); // 見出しのみ
    expect(scriptApp.createdTriggers).toEqual([{ handler: 'checkAndSend', everyHours: 3 }]);
  });

  it('再実行しても既存データやトリガーを重複作成しない（冪等性）', () => {
    const ss = createFakeSpreadsheet({});
    const scriptApp = createFakeScriptApp([]);
    const sandboxGlobals = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      Session: createFakeSession('me@example.com'),
      ScriptApp: scriptApp,
      Logger: createFakeLogger(),
    };

    loadGasCode(sandboxGlobals).setup();
    // 2回目の setup() は新しい sandbox から呼んでも、同じ ss / scriptApp を参照する。
    loadGasCode(sandboxGlobals).setup();

    expect(ss.getSheetByName(SHEET_TEMPLATE)!.getLastRow()).toBe(21);
    expect(scriptApp.createdTriggers).toHaveLength(1);
  });
});
