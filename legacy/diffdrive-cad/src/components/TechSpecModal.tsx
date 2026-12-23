import React from 'react';
import { BookOpen } from 'lucide-react';
import { FloatingWindow } from './FloatingWindow';

interface TechSpecModalProps {
  open: boolean;
  tab: 'language' | 'api';
  onTabChange: (tab: 'language' | 'api') => void;
  onClose: () => void;
}

export const TechSpecModal: React.FC<TechSpecModalProps> = ({
  open,
  tab,
  onTabChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <FloatingWindow
      open={open}
      title="技術仕様・リファレンス"
      icon={<BookOpen className="w-4 h-4 text-slate-700" aria-hidden="true" />}
      onClose={onClose}
      boundsMode="viewport"
      anchor="center"
      initialWidth={780}
      initialHeight={620}
      minWidth={360}
      minHeight={260}
      bodyClassName="p-6 space-y-5 text-sm text-slate-700 leading-relaxed"
      headerExtra={
        <div className="flex items-center gap-1 ml-2">
          <button
            type="button"
            onClick={() => onTabChange('language')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'language'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            CAD→2D高速変換の言語調査
          </button>
          <button
            type="button"
            onClick={() => onTabChange('api')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'api'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            制御関数・運動学仕様
          </button>
        </div>
      }
    >
          {tab === 'language' ? (
            <>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  CADデータから2D上面図を高速生成するための最適言語・構成
                </h3>
                <p className="mt-1.5 text-xs text-slate-600">
                  ブラウザ上でSTEP / IGES / STL / OBJなどの3D CADデータを読み込み、遅延なく2D上面投影図（シルエット＋稜線）を生成するには、
                  <strong className="text-slate-900">C++ / Rust (WebAssembly) + GPUシェーダー (WebGL2 / WebGPU)</strong>
                  の組み合わせが最も高速です。
                </p>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">言語 / 技術スタック</th>
                      <th className="py-2.5 px-3 font-semibold">得意分野・特徴</th>
                      <th className="py-2.5 px-3 font-semibold">変換速度</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr className="bg-blue-50/40">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        C++ (OpenCASCADE) → WebAssembly + WebGL2
                      </td>
                      <td className="py-2.5 px-3">
                        STEP/IGESの厳密なB-Rep解析（OCCT）をWeb Worker内のWASMで実行し、GPU正射影＋法線/深度Sobelエッジ抽出で2D図化
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-blue-700">
                        最速 (1〜15 ms描画)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        Rust → WebAssembly (`wasm32`)
                      </td>
                      <td className="py-2.5 px-3">
                        STL/OBJのゼロコピーTypedArray解析、2D凸包・輪郭抽出（geo/spade等）、メモリ安全性に優れる
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">非常に高速</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        TypeScript + TypedArray / WebGL2
                      </td>
                      <td className="py-2.5 px-3">
                        バイナリSTLの高速パースとGPUシェーダー制御。UIとのデータ受け渡しオーバーヘッドがゼロ
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">高速 (GPU併用時)</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        Python (CadQuery / pythonOCC)
                      </td>
                      <td className="py-2.5 px-3">
                        サーバー側のバッチCAD処理向け。ブラウザ単体実行ではWASM起動が重くインタラクティブ用途には不向き
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-500">サーバー向き</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                <div className="font-bold text-slate-900">本アプリで実装している高速パイプライン</div>
                <p>
                  1. <strong>STEP / IGES / BREP</strong>: C++製OpenCASCADEをWebAssembly化した{' '}
                  <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                    occt-import-js
                  </code>{' '}
                  をWeb Workerで並列実行し、UIを止めずに三角メッシュへ変換。
                </p>
                <p>
                  2. <strong>STL / OBJ</strong>: バイナリバッファを{' '}
                  <code className="font-mono bg-white px-1 py-0.5 rounded border border-slate-200">
                    DataView / Float32Array
                  </code>{' '}
                  へ直接展開し、数万ポリゴンを数ミリ秒で読み込み。
                </p>
                <p>
                  3. <strong>上面2D図生成</strong>: WebGL2の2パス正射影（深度・法線バッファ＋Sobelエッジ検出）により、外周シルエットと段差・稜線をリアルタイムに抽出。
                </p>
              </div>
            </>
          ) : (
            <>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  差動二輪ロボット 制御関数リファレンス
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  回転方向の符号規約：<strong>プラス（+）で右旋回（時計回り）</strong>、
                  <strong>マイナス（-）で左旋回（反時計回り）</strong>。
                  タイヤ径・トレッド幅の設定値と連動して物理計算を行います。
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    tank(mm, speed);
                  </div>
                  <p className="text-slate-600">
                    直進・後退を行います。両輪を同一速度で駆動します（<code>v_L = v_R</code>）。
                  </p>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    mm: 移動距離 [mm]（負で後退） · speed: 速度 [-100 ~ 100 %]（負で後退）
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    spin(deg, power);
                  </div>
                  <p className="text-slate-600">
                    <strong>超信地旋回</strong>を行います。左右車輪を逆方向に等速回転（<code>v_L = -v_R</code>）させ、車軸中心でその場旋回します（旋回半径 R = 0）。
                  </p>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    deg: 旋回角度 [deg]（+で右 / -で左） · power: パワー [-100 ~ 100 %] · ω = 2v / トレッド幅
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    pivot(deg, power, stop_wheel);
                  </div>
                  <p className="text-slate-600">
                    <strong>信地旋回</strong>を行います。指定側の車輪を停止（<code>v_stop = 0</code>）させ、反対側の車輪を駆動して停止輪を中心に旋回します（中心軌道半径 R = トレッド幅 / 2）。
                  </p>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    deg: 旋回角度 [deg]（+で右 / -で左） · power: パワー [%] · stop_wheel: &apos;left&apos; | &apos;right&apos; (または LEFT / RIGHT)
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    line(mm, power);
                  </div>
                  <p className="text-slate-600">
                    中央2センサ（<code>L / R</code>）のIIR+PID制御で黒線をたどりながら、指定距離だけ台形加速制御で走行します。端センサ（<code>L_END / R_END</code>）が黒線を踏んだ瞬間は直進ホールド（PID=0）に切り替わります。
                  </p>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    mm: 走行距離 [mm] · power: 1〜100 [%] または 101〜255 [PWM]
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    tline(mm, power[, brake, initial]); / tlineL(...); / tlineR(...);
                  </div>
                  <p className="text-slate-600">
                    第1段階で指定距離（<code>mm</code>）まで台形制御でライントレースし、その後は端センサ（<code>L_END / R_END</code>）が停止判定閾値（デフォルト 30、変更可）以上の黒線を検出するまで直前速度を維持してトレースを継続します。
                  </p>
                  <div className="font-mono text-[11px] text-slate-500 pt-1">
                    mm: 台形区間距離 [mm] · power: 速度 [% または PWM] · tlineL / tlineR で左右片側のみ停止判定
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-3.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900 text-sm">
                    wait(ms); / delay(ms);
                  </div>
                  <p className="text-slate-600">指定時間（ミリ秒）だけその場で停止します。</p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                  <div className="font-bold text-slate-900">対応しているC++構文</div>
                  <p className="text-slate-600">
                    <code>for (int i = 0; i &lt; 4; i++)</code>、<code>while</code>、<code>if / else</code>、型宣言（<code>int</code>, <code>double</code>, <code>float</code>, <code>bool</code>, <code>const int</code>）、関数定義（<code>void func(...)</code>, <code>int main()</code>, <code>void setup()</code>）、<code>#define</code> マクロ、数学関数（<code>sin</code>, <code>cos</code>, <code>sqrt</code>, <code>abs</code>, <code>M_PI</code>）に対応しています。
                  </p>
                </div>
              </div>
            </>
          )}
    </FloatingWindow>
  );
};
