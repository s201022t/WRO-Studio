import { RobotCommand, StopWheelSide } from '../types/robot';

export interface ScriptParseResult {
  commands: RobotCommand[];
  error: string | null;
}

export const DEFAULT_SCRIPT = `for (int i = 0; i < 4; i++) {
  tank(360, 70);
  spin(90, 55);
}

pivot(90, 60, "right");
tank(250, 70);
pivot(-90, 60, "left");
tank(200, -55);
`;

function normalizeStopWheel(val: unknown): StopWheelSide {
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'left' || s === 'l') return 'left';
    if (s === 'right' || s === 'r') return 'right';
  }
  if (val === 0) return 'left';
  if (val === 1) return 'right';
  throw new Error(
    `pivot()の第3引数 stop_wheel には "left" または "right"（または LEFT / RIGHT）を指定してください。`
  );
}

function assertFinite(name: string, val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    throw new Error(`${name} には有限な数値を指定してください（入力値: ${String(val)}）。`);
  }
  return val;
}

const CPP_TYPES =
  '(?:void|int|double|float|bool|char|long|short|unsigned\\s+int|unsigned\\s+long|unsigned|signed|auto|size_t|std::string|String)';

/**
 * Strip C++ parameter types inside function argument lists:
 * e.g. "(int dist, const double spd = 50)" -> "(dist, spd = 50)"
 */
function cleanCppParamList(rawParams: string): string {
  const trimmed = rawParams.trim();
  if (!trimmed || trimmed === 'void') return '';
  return trimmed
    .split(',')
    .map((param) => {
      let p = param.trim();
      if (!p) return '';
      // Remove reference/pointer qualifiers and leading C++ type qualifiers
      p = p.replace(/^(?:const\s+|static\s+|volatile\s+)*/g, '');
      const typePrefix = new RegExp(`^${CPP_TYPES}(?:\\s*[*&]+|\\s+)`);
      p = p.replace(typePrefix, '');
      p = p.replace(/^[*&]+\s*/, '');
      return p.trim();
    })
    .filter(Boolean)
    .join(', ');
}

/**
 * Transpile C++ / Arduino-style robotics syntax into executable JavaScript
 * while preserving string literals and newlines for accurate diagnostics.
 */
function transpileCppToJs(source: string): string {
  // 1. Extract string literals & char literals, and strip comments while preserving newlines
  const strings: string[] = [];
  let code = '';
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment //
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && source[i] !== '\n') i++;
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') code += '\n';
        i++;
      }
      i += 2;
      continue;
    }

    // String or single-quoted literal ("..." or '...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let lit = quote;
      i++;
      while (i < len) {
        const c = source[i];
        lit += c;
        if (c === '\\' && i + 1 < len) {
          i++;
          lit += source[i];
          i++;
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        i++;
      }
      const token = `__STR_${strings.length}__`;
      strings.push(lit);
      code += token;
      continue;
    }

    code += ch;
    i++;
  }

  // 2. Strip #include and using namespace std;
  code = code.replace(/^[ \t]*#include[^\n]*$/gm, '');
  code = code.replace(/\busing\s+namespace\s+[A-Za-z_]\w*\s*;/g, '');

  // 3. Process #define NAME VALUE macros
  const defines: Array<{ name: string; value: string }> = [];
  code = code.replace(/^[ \t]*#define\s+([A-Za-z_]\w*)[ \t]+([^\n]+)$/gm, (_, name: string, val: string) => {
    defines.push({ name, value: val.trim() });
    return '';
  });
  for (const def of defines) {
    const macroRe = new RegExp(`\\b${def.name}\\b`, 'g');
    code = code.replace(macroRe, `(${def.value})`);
  }

  // 4. Convert C++ float literals like 10.5f or 90f -> 10.5 / 90
  code = code.replace(/\b(\d+(?:\.\d+)?)([fFlL])\b/g, '$1');

  // 5. Convert NULL / nullptr -> null, std::cout/endl leftovers
  code = code.replace(/\b(?:nullptr|NULL)\b/g, 'null');

  // 6. Convert C++ function definitions: "void foo(int a, double b) {" -> "function foo(a, b) {"
  const fnDefRe = new RegExp(
    `(?:(?:inline|static|constexpr)\\s+)*${CPP_TYPES}(?:\\s*[*&]+|\\s+)([A-Za-z_]\\w*)\\s*\\(([^()]*)\\)\\s*\\{`,
    'g'
  );
  code = code.replace(fnDefRe, (_, fnName: string, rawParams: string) => {
    return `function ${fnName}(${cleanCppParamList(rawParams)}) {`;
  });

  // 7. Strip C-style numeric casts like (int)(expr) or (double)x -> (expr) / x
  const castRe = new RegExp(`\\(\\s*${CPP_TYPES}\\s*\\)`, 'g');
  code = code.replace(castRe, '');

  // 8. Convert C++ variable declarations (both top-level and inside for(...))
  // e.g. "const int N = 4;" -> "const N = 4;"
  //      "int i = 0;"       -> "let i = 0;"
  //      "double d;"        -> "let d;"
  const varDeclRe = new RegExp(
    `\\b(const\\s+)?(?:static\\s+|volatile\\s+|constexpr\\s+)*${CPP_TYPES}(?:\\s*[*&]+|\\s+)(?=[A-Za-z_]\\w*)`,
    'g'
  );
  code = code.replace(varDeclRe, (_, isConst: string | undefined) => {
    return isConst ? 'const ' : 'let ';
  });

  // 9. Inject loop iteration guard inside braced for/while/do loops
  code = code.replace(/\b(for|while)\s*\(([^;{}]*(?:;[^;{}]*;[^(){}]*|\([^)]*\)|[^){}])*)\)\s*\{/g, '$1 ($2) { __loopTick();');
  code = code.replace(/\bdo\s*\{/g, 'do { __loopTick();');

  // 10. Restore string literals
  code = code.replace(/__STR_(\d+)__/g, (_, idxStr: string) => strings[Number(idxStr)]);

  // 11. Auto-invoke C++ entrypoints main() or setup() if defined
  code += `
;if (typeof setup === 'function') { setup(); }
if (typeof main === 'function') { main(); }
`;

  return code;
}

export function compileRobotScript(source: string): ScriptParseResult {
  const commands: RobotCommand[] = [];
  const MAX_COMMANDS = 1500;
  const MAX_LOOP_ITERATIONS = 50000;
  let loopTicks = 0;

  const __loopTick = () => {
    loopTicks++;
    if (loopTicks > MAX_LOOP_ITERATIONS) {
      throw new Error(
        `ループ回数が上限(${MAX_LOOP_ITERATIONS})を超えました。for文やwhile文の終了条件を確認してください。`
      );
    }
  };

  const pushCommand = (cmd: RobotCommand) => {
    if (commands.length >= MAX_COMMANDS) {
      throw new Error(`コマンド数が上限(${MAX_COMMANDS})を超えました。ループ回数を確認してください。`);
    }
    commands.push(cmd);
  };

  const tank = (mm: number, speed: number) => {
    const d = assertFinite('tank()の距離(mm)', mm);
    const s = assertFinite('tank()の速度(speed)', speed);
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'tank',
      mm: d,
      speed: s,
      label: `tank(${d}, ${s})`,
    });
  };

  const spin = (deg: number, power: number) => {
    const a = assertFinite('spin()の角度(deg)', deg);
    const p = assertFinite('spin()のパワー(power)', power);
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'spin',
      deg: a,
      power: p,
      label: `spin(${a}, ${p})`,
    });
  };

  const pivot = (deg: number, power: number, stop_wheel: unknown) => {
    const a = assertFinite('pivot()の角度(deg)', deg);
    const p = assertFinite('pivot()のパワー(power)', power);
    const sw = normalizeStopWheel(stop_wheel);
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'pivot',
      deg: a,
      power: p,
      stopWheel: sw,
      label: `pivot(${a}, ${p}, "${sw}")`,
    });
  };

  const line = (mm: number, power: number, brake = 1) => {
    const d = Math.max(0, assertFinite('line()の距離(mm)', mm));
    const p = assertFinite('line()のパワー(power)', power);
    const b = brake ? 1 : 0;
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'line',
      mm: d,
      power: p,
      brake: b,
      label: b === 1 ? `line(${d}, ${p})` : `line(${d}, ${p}, 0)`,
    });
  };

  const tlineInternal = (
    stopMode: 'either' | 'left' | 'right',
    mm: number,
    power: number,
    brake = 1,
    initial?: number
  ) => {
    const fnName = stopMode === 'left' ? 'tlineL' : stopMode === 'right' ? 'tlineR' : 'tline';
    const d = Math.max(0, assertFinite(`${fnName}()の距離(mm)`, mm));
    const p = assertFinite(`${fnName}()のパワー(power)`, power);
    const b = brake ? 1 : 0;
    const initVal =
      initial === undefined ? undefined : assertFinite(`${fnName}()の初速(initial)`, initial);
    const argsStr =
      initVal !== undefined
        ? `${d}, ${p}, ${b}, ${initVal}`
        : b !== 1
        ? `${d}, ${p}, ${b}`
        : `${d}, ${p}`;
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'tline',
      mm: d,
      power: p,
      brake: b,
      initial: initVal,
      stopMode,
      label: `${fnName}(${argsStr})`,
    });
  };

  const tline = (mm: number, power: number, brake = 1, initial?: number) =>
    tlineInternal('either', mm, power, brake, initial);

  const tlineL = (mm: number, power: number, brake = 1, initial?: number) =>
    tlineInternal('left', mm, power, brake, initial);

  const tlineR = (mm: number, power: number, brake = 1, initial?: number) =>
    tlineInternal('right', mm, power, brake, initial);

  const wait = (ms: number) => {
    const duration = Math.max(0, assertFinite('wait()の時間(ms)', ms));
    pushCommand({
      id: `cmd-${commands.length}`,
      type: 'wait',
      ms: duration,
      label: `wait(${duration})`,
    });
  };

  const noopLog = () => {};

  try {
    const jsCode = transpileCppToJs(source);

    const fn = new Function(
      'tank',
      'spin',
      'pivot',
      'line',
      'tline',
      'tlineL',
      'tlineR',
      'wait',
      'delay',
      'LEFT',
      'RIGHT',
      'L',
      'R',
      '__loopTick',
      'abs',
      'fabs',
      'sin',
      'cos',
      'tan',
      'sqrt',
      'pow',
      'min',
      'max',
      'round',
      'floor',
      'ceil',
      'M_PI',
      'printf',
      'Serial',
      `"use strict";\n${jsCode}`
    );

    fn(
      tank,
      spin,
      pivot,
      line,
      tline,
      tlineL,
      tlineR,
      wait,
      wait,
      'left',
      'right',
      'left',
      'right',
      __loopTick,
      Math.abs,
      Math.abs,
      Math.sin,
      Math.cos,
      Math.tan,
      Math.sqrt,
      Math.pow,
      Math.min,
      Math.max,
      Math.round,
      Math.floor,
      Math.ceil,
      Math.PI,
      noopLog,
      { print: noopLog, println: noopLog, begin: noopLog }
    );

    return { commands, error: null };
  } catch (err) {
    return {
      commands: [],
      error: err instanceof Error ? err.message : 'スクリプトの解析中にエラーが発生しました。',
    };
  }
}
