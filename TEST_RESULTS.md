# 試験台帳
現段階でアプリの試験は未実施。tools/validate_examples.pyはパッケージ形式の合成サンプル検証でありアプリ合格ではない。
実装時は A01〜A25 / 実行日時 / OS・版 / コマンド / 期待値 / 実測 / PASS・FAIL・未実施 / 証拠ファイルを追記する。

## 2026-12-23 22:43 JST Windows Python 3.12
PYTHONPATH=.deps。python -m unittest -v は初回 Windows ZIP 書込が逆斜線を正規化し試験データ生成失敗。バイト列で再現後4/4成功（0.100秒）。python tools/validate_examples.py は初回 cp932 復号失敗、UTF-8 明示後5/5成功。A01〜A25 は未実施。
## 2026-12-23 22:47 JST Windows x64
Python 3.12、MSVC 14.28、WRO2027 d43dae1。python -m unittest 10/10 (0.429s)。初回 adc_min 未定義を修正。A07部分（無限ループ停止・期限・再起動）、A08理想積分500mmと±90°、A10部分（左右・符号）。A05部分 host.launch 実機設定は REJECT 6 6、合成設定 python probe.py は白面、3178周期、x=544.080189 mm、左右634カウント、動作1 Timeout。完走失敗。A01〜25全体は未合格。
22:51 JST Node 24.22.3 node --test legacy/diffdrive-cad/tests/v7.test.mjs（legacy/diffdrive-cad 内から tests/v7.test.mjs）14/14。python -m unittest 11/11 0.714s。python -X utf8 route_probe.py 合成2点 tank200 spin-90 tank450 予測13.259秒 実行24.792秒 終点449.613923,700.095836,1.571331rad。A16部分、白面。UI非表示試験のみ。
22:55 JST Python 3.12 -m unittest 15/15 0.787秒。A09部分 押出・壁・Reset、A17部分 補正差とハッシュ拒否、A19 同seed10回と別seed、wrun保存。python -X utf8 ui_probe.py は非表示Tkで探索・worker実行・保存復元24.792秒、seed51、field revision2。確認ダイアログ操作と実画面未試験。走行記録追加前の結果。
23:02 Windows x64 Python 3.12、MuJoCo 3.3.7。python -X utf8 -m unittest 18/18 2.196秒。A02 自作100×50×30mm STL/GLB/STEP誤差0.1mm以内。A09 平面期待値で2回失敗し、傾き考慮で接触深さへ変更し成功。壁0.158mm、落下200→30±2mm。A11 python -X utf8 arm_probe.py 3604周期 関節角 1.570001,-1.569998,1.570001,-1.569932 rad。A16 route_probe.py 24792周期 終点449.619740,700.101651,1.571331rad。実機未検証。
23:06 JST A22 python -X utf8 verify_firmware.py cpp で motion.cpp/runtime.cpp 終了0。pio は元キャッシュlock不可→作業用コピー、ARM GCCのDLL再配置失敗→承認済みサンドボックス外 python -X utf8 verify_firmware.py pio、PlatformIO 6.2.0 motion2350 SUCCESS 44.929秒。実機未接続。git -C ../WRO2027 status -sb は変更なし。UI再試験24.792秒 接触0 保存再読込成功。環境変数制限・原子的保存後18/18 2.469秒。
## 2026-12-23 23:16 JST Windows 64ビット・Python 3.12
- python -X utf8 control_probe.py。100mm→350.056、コンパイルエラー検出、200mm→450.066、後進100mm→149.944（初期250）。白面は異常9、中央2個黒は初回異常10で失敗。現行line.hで両方黒はUnknownと確認し、異常試験を保持。中間反射率0.5で分岐ループを含むline(100,5)完走。
- python -X utf8 -m unittest 24件成功 3.060秒。python -X utf8 reset_probe.py 10回同一 d80c6e5b733c2f433dfd925d47a153253b90b7e777b7f23ca74ace9aec90557a。
- python -X utf8 benchmark.py 非表示1366×570 60,000周期。平面3600描画 p50/p95 3.719/6.605ms CPU19.562s、立体1800描画2.851/4.537ms CPU10.672s。状態ハッシュ両方64472c72ee7c。実FPS、GPU、複雑場面未計測。
- python -X utf8 ui_probe.py 24.786秒、接触0、終点449.608424,700.098268,1.571327。保存seed51、版2。実画面の検索操作は docs/evidence/route-3d.jpg と route-2d.jpg（候補選択追加前）。A22成功。実機A23未検証。
23:28 JST。python -X utf8 visible_benchmark.py 60秒×2、2D 5171描画FPS p5/50/95=53.73/93.85/180.60、CPU 59.44秒、105.2MiB、3D 5120描画60.01/84.46/165.19、CPU59.45秒、104.5MiB。同一ハッシュ64472c72ee7c。合成入力の描画ループで実ディスプレイの更新回数ではない。python -X utf8 comparison_probe.py 3動作24.79秒0.4mm、6動作50.06秒0.3mm、いずれも接触0。実画面でタブと検索を再確認。
23:29 JST 最終再試験。Windows 64ビット、Python3.12、PYTHONPATH=.deps。python -X utf8 -m unittest 33/33（5.793秒）、python -X utf8 tools/validate_examples.py 5/5、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14/14（2.801秒）。python -X utf8 ui_probe.py は新レイアウトで24.786秒、接触0、終点449.608424,700.098268,1.571327、seed51・版2保存復元成功。git diff --check 終了0、改行コードの警告のみ。WRO2027 main変更なし。
