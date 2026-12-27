# 試験台帳

## 2026-12-27 ユーザー指摘の直接修正（Linux / 51fb08a基準）
固定ドットのディスク保存・空リスト・別コース分離試験、V7 Senior 54接続点/52直線の全中点を公式PDFの反射率で確認する試験が成功。Python構文確認、git diff --check。実コース88物体と新設計例のNode探索4目標 (513,279), (513,693), (914,693), (480,186.8) は各約0.95/3.73/1.66/1.15秒。LinuxではSTL頂点をNumPyで直接読み取って既存寸法検査を実行し、Pythonセンサー検査関数はソースから直接読み込んだ（Windows Job Object、MuJoCo、Tk未使用）。4目標全て、従来のライン一括検査は不成立、区間分割後に既存のセンサー判定を満たすライン区間を確認。実コースの候補生成・C++・Windows GUI/物理統合を成功と主張しない。test_user_regressions.py の test_real_senior_line はWindowsで未実施。走行時間、異常22、別PC、UI全体再設計、新機体の走行は未検証。

## 2026-12-27 走行時間優先（e1ffeaf＋差分）
Windows 10 19045、Python 3.12.10。./python.cmd tools/quality_gate.py --scope route --scope ui --scope visual --scope core --scope portable の .build/quality/20261227T072851423352Z で10ゲート成功。経路21件、物理25件、安全6件、UI11件。visual 2件は自動判定BLOCKED、独立目視で16枚の一致を確認。UIログにpoll残留があり、終了時キャンセルと候補一覧の速度表示を追加。--scope drive --scope ui を20261227T073043543388Zで再試験し全3ゲート成功。speed-choice.pngで10%のS字通過を確認、5%選択も試験。./python.cmd -m unittest test_season tools.test_quality_gate は19件成功。

drive-compare.log の各1回、単位は秒。season.wrobot（暫定164 mm）、合成試験路の開始(250,250,0)、同じ外形・障害物・目標姿勢・5 mm余裕。Studioは両速度を一括探索。V7はbalanced、arc/shift有効、同じ速度上限、ライン5%。探索はNode起動を含み、Studioはライン抽出を含むがV7には抽出済み網を渡す。予測モデルが異なる。各組は上限5% / 10%の順。

|条件|Studio探索|Studio最短予測|指定動作の予測|V7探索|V7予測|MOTIONシミュレーション|
|---|---:|---|---|---|---|---|
|ライン200 mm|0.211|6.320 / 3.195|6.320 / 6.320|0.152 / 0.142|3.400 / 3.400|未測定|
|円弧90度|0.140|13.221 / 6.716|14.060 / 7.065|0.346 / 0.375|7.061 / 3.825|未測定|
|S字400×100 mm|0.139|14.396 / 7.346|15.687 / 7.879|0.338 / 0.398|7.742 / 4.274|未測定|
|円弧→前進200 mm|0.140|20.310 / 10.190|20.310 / 10.190|0.455 / 0.588|10.461※ / 5.625|未測定|
|S字→前進200 mm|0.143|21.937 / 11.004|21.937 / 11.004|0.498 / 0.660|11.142※ / 6.074|未測定|
|直進600 mm|0.160|18.820 / 9.445|18.820 / 9.445|0.340 / 0.439|10.067 / 5.133|未測定|

※ V7は目標ごとに探索し、5%では境界に旋回が入るため前進通過と比較不可。10%でも幾何上の前進接続のみで連続速度は未確認。Studioのライン上最短は直進、単独の円弧・S字の最短は旋回＋直進＋旋回。候補の時間を走行実績と解釈しない。host.snapshotの照合値5e5ed2d6と承認値42cce79eが不一致のため外部制御は未実行。走行時間・接触・終点誤差はnull。

## 2026-12-27 Windows 10 19045 / Python 3.12.10 / GTX 970（ad78a56＋差分）
./python.cmd tools/quality_gate.py の各scope。証跡は .build/quality/20261227T 以下相当の各UTCフォルダ（末尾Z）。
- 071245104656 ui/visual 初回。071336298453 route/e2e → 071729431606 portable/route/ui/visual。portable 4件、route 3件成功。route-metrics.log の同一合成入力でライン0.742→0.209秒、curve 0.533→0.144秒、shift 0.686→0.143秒。各1回、候補・停止数・予測秒一致。実走行時間は未測定。
- 071438482510 performance 成功（UI修正前）。Senior各60秒 p5/50/95 fps 2D 78.71/158.67/200.12、3D 86.44/159.25/186.06、状態hash一致。
- 150%相当でボタン下端667pxに対し表示398px。初回ホイール試験は選択欄を対象にして失敗。見出しに変更後も442pxで失敗し、Canvas座標に修正。マット画像不足は公式PDFからprepare_displayで生成。071910666912 core/ui/visual 物理25・経路18・安全6・UI10・layout成功。visualは自動判定BLOCKED、撮影成功。独立再レビューで初回と16枚一致、.build/comparisonの両コース8枚確認。P0/P1残なし、P2標準機体左部品。Tk倍率試験でありOS倍率全条件未確認。
- 072042805523 e2e --trusted-motion 再試験。course-data成功、通常・変更・搬送・固定の4件FAIL。照合値5e5ed2d6と承認値42cce79eの不一致で実行前停止。異常22の再現ではない。

## 2026-12-27 ハーネス整備（基準 6ac9eece392d、作業差分込み）
Linux / Python 3.12.16 / Node 24.24.0。`python tools/quality_gate.py --scope portable` 終了0、harness/schema/packages/V7の4ゲートPASS。その他scopeはWindows/ライブラリ不足でBLOCKED（終了2）。実UI・GPU・MSVC・MOTION・実機・CIは未確認。静的デザイン検査は余白と指定色のコントラストに限定。独立レビュー未実施。ログはローカル `.build/quality/`。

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
12/24 Windows Python3.12。path_probe.py 初回座標変換とグラフ接続失敗後修正しcurve(200,-90)14.08秒・shift(400,-100)14.73秒・line(200)6.33秒。import_season.py 初回PDF context manager非対応、Junior盤外の予備部品除外後成功。Senior初期28点、Junior27物体。senior_probe.py 開始(1058,140,π) 318/425mmで33点、関節自重対策後490mm指令＋60mm後進で17.364秒、工具中心(585.96,50.91)、暫定43点。接触チャタリングあり。
## 配布と描画の再試験
Windows / Intel UHD / ./python.cmd visible_benchmark.py --senior --short、各10秒。初回約19 FPS。形状キャッシュ、RGBA転送・画像再利用後、2D p5/中央値/p95=28.33/31.18/32.35、3D=22.65/31.84/33.46。CPU秒8.97/8.95、RSS 237.1/229.2 MiB、軌跡両方2aed2e6eca21。60未達。./python.cmd build_release.py --test は既存.deps使用の日本語別パス、40件中36成功、公式資料依存4スキップ。
## 12/24 統合再検証
Windows x64、Python 3.12、MSVC、隣接d43dae1、合成反射率。以下は ./python.cmd 経由。
- junction_probe.py は交差・左T・右Tの順に検出して停止。x=390.56/390.27/390.27 mm。spin(90/-180/37,5) は -90.034/+180.006/-37.112度で期待符号、差2度未満。
- senior_probe.py の旧43点は開始時s26_35と接触していたため採用しない。mission_probe.py は (1035,145,π) で初期干渉0を確認。生成tank(467,5)→停止→tank(-60,5)→停止。探索0.109秒、予測16.60875秒、シム16.631秒、PC13.696秒。接触相手s26_34のみ、2回（離隔50 ms超で再計数）。中心639.00,56.10、(600,85)から48.54 mm、60 mm内で解放、28→43点。機体は776.80,153.33、車体を評価する場合は約149 mm差で不成立。公式開始位置からの全走行ではない。
- -m unittest test_share は2件成功。合成ホールドアウト、既知係数でRMSE 0、取り消し時の基準CSV完全一致、異なる版と走行拒否。-m unittest は追加試験前42件成功。
- layout_probe.py でTk倍率100/125/150%、800×510、1080×620、1366×768、4タブのスクロール範囲成功。OS設定の変更はしていない。Windows実画面で立体→平面切替。local-data/senior-3d.jpg、senior-2d.jpg はローカル限定。
- -m unittest test_season.Season.test_scoring は合成配置で当初223点。セメント10個のはみ出しを修正し満点233、色違い228成功。import_season.machine() でSeason.stepの28ソリッドを抽出。
## 12/24 走行・性能追加分（Windows x64、Python3.12、d43dae1）
- ./python.cmd visible_benchmark.py --senior 各60秒。初回2D/3D中央値24.76/25.33 FPS。色キャッシュ、RGBAバッファ、軌跡の表示点削減後、2D p5/50/95=26.75/30.40/34.26、1824描画、CPU 56.91秒、RSS 244.4 MiB。3D 15.54/30.84/35.15、1605描画、CPU 57.23秒、RSS 244.5 MiB。両方6785d4987e22。Intel UHD、GPU負荷率未計測。平均FPSは30.4/26.75、60未達、常時30未達。
- ./python.cmd carry_probe.py は載荷済み合成機体のC++実行。100 mm保持後に1番腕で排出し最高88.2 mm、着地7.5 mm。./python.cmd pallet_probe.py は別の床置きパレットで生成C++を検証。95 mm接近→1430 μs→100 mm搬送→1500 μs→80 mm後退。荷物高さ8→13.23→8 mm。最終X601.05、目標600±15、接触なしで解放。予測10.054秒、実行10.090秒。
- ./python.cmd distance_probe.py は15 mmで15.837 mm、1000 mm単発はREJECT 1 6。1命令30秒制限のため500 mmずつに分け1000.578 mm、31.566秒、左右差1 mm未満、負方向の速度なし。実機は変更なし。
- ./python.cmd integrated_probe.py 非表示Tkで検索→生成→実行→記録を確認。フォーク10.090秒、工具16.631秒、Senior 9.253秒・初期28点、Junior 5.223秒、すべてfinished。事前に固定した同じ入力のみ信頼。
- 旧ZIPの drive.cpp、合成 line(100,50) は1426周期、X250→431.27。60 mm/720と仮想機体62 mm/420の不一致で距離精度は不合格。実機精度検証には使わない。
- 補正履歴・センサー設定、汎用区域、支持点付き合成機体の浮上着地、バリア25への接触と減点、球落下21点→リセット28点の試験を追加。初回支持点モデルの直進ずれを接触時定数で改善。
## 12/24 最終ローカル検証

- ./python.cmd archive_probe.py は確認済みZIP入力01d3ff83…の試験。同じ合成デモ上で2ch、60 mm、720カウントに合わせた機体は1,112周期、X353.017、100 mm指令に対し+3.017 mm（判定±5 mm）。
- ./python.cmd -m unittest は52/52成功、失敗0、7.245秒。./python.cmd tools/validate_examples.py は5/5。node --test legacy/diffdrive-cad/tests/v7.test.mjs は14/14、2.596秒。git diff --check はエラーなし。
- ./python.cmd layout_probe.py は1366×768、1920×1080、2560×1440と100/125/150%の9通りに対し、4タブでTk換算と描画幅を指定し平面・立体で同じ状態と画像サイズを確認。OSの物理解像度と拡大率の全組合せは未実施。
- ./python.cmd build_release.py --test は dist/WRO-Studio-19e57df100d59d1b.zip（102142バイト）、同じPCの別パスで45成功、失敗0、公式資料依存7スキップ、5.569秒。./python.cmd release_probe.py dist/WRO-Studio-19e57df100d59d1b.zip は許可リストと全ファイルの同一性検証後、試験ハーネス2本のみを足してフォーク搬送を実行。10.090秒、搬送差1.1 mm、車体差0.2 mm、接触1回。外部依存、MSVC、d43dae1 は同一PCの既存導入分を参照。クリーンな別PC未検証。
- 採点明細追加後の ./python.cmd integrated_probe.py 再試験は4/4成功。全走行記録のfinished、Senior通常28点・工具43点のprovisionalScoreを検査。合成フォーク10.090秒、工具16.631秒、Senior9.253秒、Junior5.223秒で再現。
## 追加試験の経過
旧実装で mission_probe.py 相当の制御を再実行しX776.80、Y153.33を再現。追加直進でも車輪と底板が接触し位置差が残る。試験中の簡略場面は採否に使わず、最終判定は全88物体で実施する。MuJoCo 3.8.1静止物休止のみでは初期得点が0になり失敗。別データで接触を再計算し28に復帰。短時間平均62.4/63.8 FPS、距離探索を同時に走らせた60秒平均59.32/59.15 FPS。後者は単独試験と区別する。
## 追試の確定値（Windows x64、Intel UHD、Python 3.12、MuJoCo 3.8.1）

- ./python.cmd visible_benchmark.py --senior 単独、60秒ずつ、CAD表示・1 ms固定・左右入力0.12/0.15、計12万周期。2D 3854描画、平均64.20、p5/50/95=52.20/65.69/76.12 FPS、物理185.82 μs/周期、CPU55.50秒、RSS242.2 MiB。3D 4455描画、平均74.22、p5/50/95=47.49/85.48/108.57 FPS、物理211.04 μs/周期、CPU55.86秒、RSS243.4 MiB。軌跡ハッシュは両方1be69b5caba8。旧平均30.40/26.75。両方平均60以上、常時60未達。測定対象は合成入力による画面更新完了で実C++の処理速度やモニター表示回数ではない。休止導入前の軌跡とは異なる。
- ./python.cmd mission_probe.py はd43dae1で全88物体、開始(1035,145,π)、物体目標(600,85)半径60、車体目標(628,145,π)を固定。元の467/-60 mmは旧環境149.03 mm、新環境124.3 mm。新環境で467/-7は72.0、490/-7は76.5、520/-7は57.2、580/-7は51.16 mm。いずれも暫定43点。最良は車体(678.52,153.06)、工具(593.32,57.35)、工具差28.45 mm、角度差0.073度、接触対象s26_34のみ、解放成功。探索0.574秒、予測18.506秒、走行18.813秒、PC9.42秒、再実行4.26秒。元走行16.631秒より2.182秒長い。目標での工具干渉を別状態で確認。物体条件は成立、車体の5 mm条件は未達。
- ./python.cmd -m unittest は57成功、0失敗、10.381秒。./python.cmd layout_probe.py で範囲を切り抜いた画像と画面座標の整合を再試験。./python.cmd build_release.py --test は配布版47成功、0失敗、資料依存10スキップ（5.794秒）。配布ZIPのSHA256は E9DD1F9B66671B4A7E216C8CBA047EE1F9A75A86945284E0C9E03BF3C30ACF3F。
- ./python.cmd release_probe.py dist/WRO-Studio-e9dd1f9b66671b4a.zip --fresh で開発用PYTHONPATHを外しユーザーサイト無効で新規展開。公式PyPIからsetup.cmdで導入し47成功、失敗0、資料依存10スキップ。配布コードのC++フォーク搬送は10.090秒、物体差1.0 mm、車体差0.2 mm。同一Windows・既存Python、Node.js、MSVC、許可済み制御ヘッダーを利用。別PCそのものではない。
- ./python.cmd integrated_probe.py 4/4成功。5候補すべてで目標姿勢に置くと工具s26_34と干渉。保存記録で51.1621 mm・干渉IDを確認。Senior通常9.253秒、Junior5.223秒。./python.cmd tools/validate_examples.py 5/5、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14/14。git diff --check成功。

## Senior 工具の向きと離脱経路の追試

Windows、MuJoCo 3.8.1、d43dae1、./python.cmd mission_probe.py。Senior 88物体のまま7候補を実行。105 mm後退は車体 (630.019,148.429) mm、誤差3.9797 mm、角度差1.268°、工具 (554.273,58.870) mm、向き0.139°、搬送差52.666 mm、s26_34のみ接触3回、終了時離脱。暫定43点。予測28.436秒、走行29.369秒、PC 8.32秒、再試行6.157秒。106 mm後退も4.383 mmで43点。旧51.162 mm案は18.813秒・搬送差28.445 mm。./python.cmd -m unittest test_ui は初回に寸法参照順、上下帯の消去漏れで失敗。修正後3件成功。移動後の差分転送と全描画が3視点で画素一致。

## 描画と回帰試験
Windows Intel UHD Graphics、./python.cmd visible_benchmark.py --senior、各60秒、合成連続入力。2D 7468フレーム、平均124.44 FPS、下位5%点90.65 FPS、16.67 ms超0.17%、最大23.88 ms。3D 7918フレーム、平均131.93 FPS、下位5%点94.57 FPS、16.67 ms超0.06%、最大24.42 ms。物理1ステップ178.93 / 179.35 μs、RSS 243.1 MiB、両ログ先頭1be69b5caba8。実ディスプレイのリフレッシュ計測は含まない。
./python.cmd integrated_probe.py --live 初回は4例完走。時間源がGetTickCount64（15.625 ms）で描画の下位値が量子化したため初回FPSは採用せず、走行同期と試験をperf_counterに変更。./python.cmd -m unittest 57件、./python.cmd tools/validate_examples.py 5件、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14件成功。

## 2026-12-24　画面更新と配布確認

./python.cmd integrated_probe.py --live 高分解能時計で4例成功（fork、工具43点、Senior 28点、Junior）。1280×800、工具搬送のTkアイドル到達間隔で平均89.27 FPS、p5 38.70、60未満19.06%。タイマーとイベント処理調整後 ./python.cmd integrated_probe.py --live --delivery --timing で105 mm案を再生成・実行、29.369秒、43点、3.9797 mm、平均97.81 FPS、p5 85.57、60未満0.44%。最終 ./python.cmd -m unittest 58件成功。./python.cmd build_release.py --test は48件成功、ローカル資料等に依存する10件スキップ。./python.cmd release_probe.py dist/WRO-Studio-41586657c64a1904.zip は同じPCの別フォルダー、既存依存でfork走行10.090秒、車体差0.19 mm。別PC未検証。

## Senior 搬送短縮

Windows、MuJoCo 3.8.1、WRO2027 d43dae1、./python.cmd mission_probe.py で全88物体、9候補。再生成後24.155秒、暫定43点、車体 (631.943,147.942) mm、差4.91935 mm、角度差1.7004°。工具 (556.869,58.719) mm、差50.50739 mm、接触2回、s26_34のみ、終了時離脱。予測23.062秒。106 mm後退案24.254秒・50.577 mm・車体4.63 mm。./python.cmd -m unittest test_ui test_season 17件成功。

./python.cmd integrated_probe.py --live --delivery --timing（短縮105 mm案、1280×800）。10 ms更新で平均98.14 FPS、60未満0.50%。8 ms更新で平均121.80、最大448.72 ms。最終姿勢を先に送って最大100.15 ms、走行前のGC追加後は平均124.64、p5 108.73、60未満9回（0.299%）、最大21.06 ms。最終姿勢の表示から試験復帰まで492.87 ms（記録作成と試験側待機を含む）。24.155秒・43点・車体4.919 mmを維持。Tkの更新間隔でありパネル表示周期は未測定。
./python.cmd visible_benchmark.py --senior --short Intel UHD Graphics 各10秒、2D/3D平均177.04/178.27 FPS、60未満0.17/0%、最大21.97/16.18 ms。物理ログ69697da32494一致。旧60秒試験と区別。
./python.cmd -m unittest 59件、tools/validate_examples.py 5件、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14件成功。./python.cmd build_release.py --test 49件成功・10件スキップ。./python.cmd release_probe.py dist/WRO-Studio-b64e1b69db1dc139.zip 同一PCの別フォルダーでfork 10.090秒、車体差0.19 mm。

## 9区間の再現と切り分け

./python.cmd integrated_probe.py --live --delivery --timing。旧短縮経路の3552、4064、4664、5304、8160、12416、13784、13816、13848 msで幅1047画素、帯高375〜380画素を毎回全転送。高さ±1画素、描画14 ms超。上下16画素余白導入後は該当区間0回、別の2736 msで状態到着間隔21.45 ms、描画5.96 ms、更新間隔23.94 msの1回。平均124.89 FPS、60未満0.033%。./python.cmd -m unittest test_ui 5件成功。

## 統合改修

起点 dcfcc5d と origin/main 一致。V7対応表 docs/14_V7.md。Windowsの隣接WRO2027およびリモートは d43dae1。control.h の Fault は0〜21、旧ZIPのHAL応答は0。報告22はこの版で未再現。次に実行診断を追加し実画面で検証。

## 統合改修

99d4173からの変更。Windows、MSVC 2019 16.8、MOTION d43dae1。./python.cmd course_ui_probe.py で表示中のフィールド選択・経路タブ・クリック2点・検索・生成実行・リセット。Senior 88物体 8.957秒、Junior 27物体 5.594秒、いずれも5 mm以内・接触0。合成フォーク10.090秒で解放。異常22未再現、当該制御ソースとログが必要。./python.cmd -m unittest test_diagnostics test_job test_world test_ui 24件成功。22の注入は診断表示のみ。MSVC 2026実機未検証。次は固定ドットと経路編集。

## 統合改修

0928160から固定ドットを任意のproject v1拡張として保存。V7の左下原点を維持。./python.cmd -m unittest test_route test_ui と test_dots は計16件成功。./python.cmd course_ui_probe.py は固定点に吸着後2点走行、Senior 8.677秒、Junior 5.022秒で5 mm以内、合成フォーク10.090秒で解放。次は汎用搬送探索と機体表示。

## 統合改修

d6ec637から旧工具動作列をregression_routes.pyに隔離。./python.cmd mission_probe.py は回帰専用で43点、車体4.919 mm、工具50.507 mm、24.155秒。通常探索の実績と区別。汎用案は物体の外形・搬送軸・接触位置・離脱・明示済みアームの時点から試走。Seniorの旧配置では直線5案のみで同等精度未達。./python.cmd -m unittest test_season test_route は25件成功。承認済みMOTIONのpass経由直進で200 mmに対し200.052 mm。次は機体単体表示・独立選択。

## 統合改修

6826329から機体単体表示・90度回転を実ウィンドウで確認。./python.cmd -m unittest test_ui test_season.JuniorShuffle は7件成功。Juniorは5色中4色と粒10個を20シードで再現。CAD新規変換は倍率1、旧資産を上書きせず。VS Code検出済み、起動は未検証。次は初回走行と配布、実コース再試験。

## 統合改修

ab31e28から初回直進制御を独自sample.cppに分離。ローカルの配布ZIPのみMSVC /MDでコンパイルしSHA256を固定。ソース版は内蔵Python。最初の停止試験はイベント処理順が原因で失敗し、開始直後に停止予約するよう修正。./python.cmd build_release.py --test 68件中57成功、11件資料依存スキップ。release_probe.pyで同一PC別フォルダーの再ビルド照合とフォーク完走。別PCは未検証。次は競技物体の定義とUI再試験。

## 統合改修

e268aaaから物体の表示資産と衝突を分離。OBJ、自己完結.io、重心、反発近似、回転・直動関節を追加。./python.cmd -m unittest test_cad test_packages test_ui test_world 34件成功。未同梱部品・暗号化.io・外部材質は拒否。実物の可動機構との一致は未検証。次は複数姿勢の実UI再試験。

## 統合改修

b183acaから ./python.cmd course_ui_probe.py --changed を実施。180度開始、シャッフル後Senior 2146259322は7.666秒、Junior 1076270256は5.298秒で2点完走、各5 mm以内。MSVC2019。VS CodeでRobotとprogram.hの起動確認。表示4724×2286、センサー2362×1143、異方性8倍、機体4x MSAA。実画面で下部がタスクバーと重なったためDPI対応・最大化で修正、再確認。layout_probe.py は3倍率3解像度で完走。次は最終コース性能・配布の再試験。

## 統合改修

ad8b140から使用動作の追加・除外と保存、比較詳細を実装。./python.cmd -m unittest test_route test_ui test_example 22件成功。./python.cmd integrated_probe.py --live --delivery --timing は高精細化直後平均110.76 FPS、60未満20回。頂点照明と角度別異方性に変更後124.49 FPS、最長17.123 ms、60未満1回。常時60未達。次は最終試験と仕様照合。

## 統合改修

bd19a55からWindowsで ./python.cmd ui_probe.py と control_probe.py 成功（通常実行経由に修正、異常9も検出）。course_ui_probe.py 通常と --changed 各PASS。Senior 8.677/7.666秒、Junior 5.022/5.298秒、変更時seed 801838188/1259719240、全て5mm以内。フォーク10.090秒、物体1.0mm・車体0.19mm、解放済。display_probe.py 同じ983×702視点でマットだけ低解像度と高解像度を比較、.build/comparison に限定保存。90度操作各1回20.08/21.78ms。次はMSVC検出と全回帰。

## 統合改修

ac64992からMSVC検出を両ProgramFilesで比較。2019実検出、18系併設・別フォルダ・未導入・検出失敗を模擬。test_seasonで実マット黒白ADC、単体配置した3工具・タイル・Junior接触PASS。セメント中央衝突の初期仮説はFAIL、高さ9.6mmが中央下を通過し左車輪では衝突する両条件を確認。./python.cmd -m unittest 75件、tools/validate_examples.py 5件、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14件成功。次は配布版再生成。

## 統合改修

f492cfdから機体プレビューに投影影を追加。./python.cmd -m unittest test_ui 7件成功、display_probe.pyで両部門の影を確認し90度20.27/20.93ms。integrated_probe.py --live --delivery --timing は24.155秒、暫定43点、平均124.86 FPS、最長15.847ms、60未満0回（単発）。build_release.py --test は75件中13件資料なしで除外、release_probe.py で28efa573c204946b版再ビルド一致と展開走行10.090秒。次は回帰経路の調整検証。

13ab9c9からWindowsで ./python.cmd integrated_probe.py --delivery --timing と --live 併用を実行。押し込み266mm、再進入17.80/17.81度は再接触で不採用。17.78度は24.133秒・4.9098mm。17.77度を車体余裕で採用、24.140秒、車体4.89012mm、工具50.19227mm、1.29度、暫定43点、接触2回・終了時非接触PASS。工具目標600,85・半径60、車体628,145を維持。平均124.45 FPS、下位5% 110.53、60未満1回で常時達成FAIL。6480msで区間57.11ms、生成間隔7.75ms、待ち1.58ms、描画54.98ms、idle 1.61ms。帯不変で部分描画135×126。全画面再転送ではなく描画区間での遅延。GPUかOS待ちかは未分離。

## 統合改修

abbc63fからJunior暫定採点を画面・走行記録に接続。./python.cmd -m unittest test_season.Season.test_junior で初期30点、部分117点。満点配置が塔の跳ね上がりで205点となる不具合をJunior接触拘束の緩和で修正、2秒後230点。部分展示とバリア移動確認。course_ui_probe.py --changed はSenior 2012030078 7.666秒28点、Junior 888854781 5.298秒30点、記録一致。公式照合は暫定。

## 統合改修

42453edから ./python.cmd integrated_probe.py --live --delivery --timing。Tk画像再利用後は記録開始時20.33ms、最終描画待ち追加後も開始時918×352転送等で60未満3回。走行中だけ物体の変位を0.1画素まで累積し終了時に反映。再測定平均124.48 FPS、最長15.331ms、60未満0回。描画指示・読戻し・転送最大2.11/3.82/5.81ms。43点24.140秒維持。test_ui 7件成功。単発のため継続測定。

## 統合改修

83fb78cから原寸CADの別登録と衝突表示を追加。./python.cmd -m unittest test_cad test_ui 13件成功。display_probe.py で両部門の機体リストから原寸を選択し切替。視点・物理状態不変。旧倍率版180×158×95に対し原寸416.64×238.19×94.98、中心差0、片側最大118.32mm差。未確認の取付位置を決め打ちせず物理は維持。画像は.build/comparison限定。

## 統合改修

5d633f4から把持・搬送・離脱を含む複数点の汎用探索を追加。./python.cmd course_ui_probe.py --carry でUIから承認済みMOTION d43dae1を比較。フォーク5案中3成功、選択再実行9.716秒、搬送差4.9mm・車体差0.13mm。Senior通常探索8案中6搬送成功、最上位43点18.81秒・工具28.4mm・車体51.16mmで車体5mm未達。回帰専用案は不使用。-m unittest 77件、tools/validate_examples.py 5件、V7 14件成功。

## 統合改修

28d1c24から全コースで車体5mm以内なら搬送誤差を優先。./python.cmd course_ui_probe.py --carry 再試験でフォーク1.0mm案を首位、不成立の実行拒否、Senior 51.16mm圏外表示を確認。工具回帰の再測定は平均124.90 FPS、最長16.530ms、2回連続60未満0回。

## 統合改修

e38e58dからJunior石畳境界を矩形から印刷図の折れ線近似へ変更。./python.cmd -m unittest test_season.JuniorShuffle test_season.Season.test_junior 3件PASS。茶色領域の上端試験は緑地の座標を指定したため初回失敗し印刷図と照合して補正。青線と来場者枠を除外、赤バリア下を含む。

## 統合改修

086be50から姿勢を配列で渡し休止物体の反映を分散。course_ui_probe.py --junior 最終更新17.771msから13.185ms、--changed Senior 1518302654 最大14.134ms・Junior 1029537303 最大11.337ms。integrated_probe.py --live --delivery --timing 平均124.66 FPS、最大13.730ms、43点24.140秒。4走とも60未満0回（Tk idle間隔）。test_ui 7件成功。

## f263b9d 統合再試験

Windows x64、Python 3.12、MOTION d43dae1、MSVC 2019。各スクリプトを ./python.cmd から実行。

- -m unittest 78/78、tools/validate_examples.py 5/5、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14/14 PASS。
- display_probe.py 原寸と物理形状をSenior/Juniorで切替。カメラ・物理状態不変。90度操作は22.97/26.16ms。走行中のFPSとは別測定。
- build_release.py --test 65成功、資料なし13除外。release_probe.py dist/WRO-Studio-ec7ba2cd802c34fd.zip で再ビルド照合・展開後フォーク搬送10.090秒、物体1.0mm・車体0.19mm PASS。SHA256 ec7ba2cd802c34fd41daad7dd57e52355e82cfdd9a7f93dae07d11a5999eb241。別PCはBLOCKED。
