# 受入確認表

## 2026-12-27 開発ハーネス監査（アプリの再受入ではない）
Linuxでportable 4ゲートPASS。Windows UI、MOTION、Senior/Junior、GPU・配布・実機は今回再検証不可。REWORK-A02/A03/A04/A05/A09/A10/A15/A16は新たにPASSとしない。現行route.pyはbend候補をsynthetic機体に限定し、cpp()は通常速度5%を生成する。これらはソースで確認した制約であり、速さや実機対応の改善は未実施。次の試験はdocs/16とSESSION_HANDOFF冒頭。


Windows x64、Python 3.12、MSVC 14.28、Node.js 24.22.3。合成デモ、WRO2027 d43dae1。数値と試験失敗は TEST_RESULTS.md を参照。合成試験の結果は実機精度を保証しません。

|試験|確認内容|残件|
|---|---|---|
|A01|demo機体の車体・両輪・4センサー・4サーボ表示、機体寸法|任意の機体での実寸照合|
|A02|test_cad で100mm自作GLB/STL/STEP、円筒、凸包|複雑なアセンブリの向きと縮尺|
|A03|ui_probe で別フォルダーへ保存・再読込、生成ソースと配置復元|別Pythonプロセスでもseed復元済み|
|A04|test_packages でパス、重複、圧縮率、リンク、未知版、資産欠落拒否|実際の上限付近のメモリ測定|
|A05|control_probe と A22 で実C++、分岐ループとセンサー応答、別ビルド|RP2350割込の再現対象外|
|A06|距離変更時のハッシュ更新、不正な引数で失敗、次の正常走行|外部エディタ保存と同時実行の競合|
|A07|無限ループ、時間切れ、停止、孫プロセス回収、再起動|各コンパイラ異常の網羅|
|A08|test_world 理想直進500mm、正負90度|実機誤差とは別|
|A09|動的接触、押し出し、壁、持上げ、落下|任意速度の連続衝突保証なし|
|A10|ライン4ch左右、遅延と乱数再現、IMU・カウント符号|実機ノイズ・応答計測|
|A11|arm_probe で4関節の符号と端、合成接触|実パルス較正|
|A12|reset_probe 同一10走行、関節と競技物リセット|複雑場面の反復検証|
|A13|60,000周期の平面・立体ハッシュ一致|長時間切替時の資源測定|
|A14|test_route 3点障害物回避、進入不可、キャンセル|旋回中のみ壁に接触する例も拒否|
|A15|ライン可否、後進、符号、容量超過、未確認APIを生成対象外|追加検証は下表|
|A16|V7、専用生成先、MSVC、実行、保存。予測と実走行を別表示|比較時に候補2件を物理評価済み|
|A17|track・左右gain、ハッシュ不一致拒否、同条件の軌跡比較|実測動画の検証|
|A18|未知の補正値拒否、解除時に基準へ復帰|実動画の品質判定はアプリ外|
|A19|同一seed10回と別seed、配置重複判定|Seniorの色別制約を追加確認|
|A20|Windowsで起動、経路検索、2D/3D表示。証跡は evidence/studio.jpg、evidence/studio-route.jpg|150%DPIと複数解像度の実機確認|
|A21|visible_benchmark と benchmark で各60秒、CPU、メモリ、描画時間|GPU使用率と複雑場面|
|A22|motion.cpp、runtime.cpp、PlatformIO motion2350成功|書込なし|
|A23|未実施|同一ソースの独立実機走行動画未入手|
|A24|前進100・200、後進100、符号確認。実APIはspin|15/1000mmを追加確認。実機の停止挙動未検証|
|A25|requirements.txt、decisions、同梱対象から依存実体と作業キャッシュ除外|再配布権と第三者ライセンス最終確認|

## 統合仕様22節の追加確認

|分野|試験と結果|判定上の制約|
|---|---|---|
|公式フィールド|test_season、mission_probe。印刷寸法、線、公式STL、複合形状、12シード、28/21/43/228/233点、Junior、復元|近似領域・破損判定の制約は11_SEASON参照。公式審判との一致未検証|
|機体|test_cad、import_season、integrated_probe。28ソリッド、補完輪、連続回転関節、別機体|実寸とCADの対応、外観と動画の照合はBLOCKED|
|制御|control_probe、junction_probe、distance_probe、arm_probe、archive_probe。実C++・交差点・左右T・旋回・長短・同期・サーボ・エラー復帰|実機の設定・電源、割込応答は未検証|
|競技動作|pallet_probe、carry_probe、mission_probe、test_world、test_season。床からの回収・搬送・離脱、壁・バリア・得点|合成フォークとSenior工具区間を区別。実機回収は未検証|
|経路|test_route、path_probe、integrated_probe、comparison_probe。迂回、曲線、ライン、微旋回除去、腕可動域、生成と実行|押し時に車体位置差149 mm。移動物を含めた実行比較が必要|
|AI・補正|12_AI、test_share、test_packages。生成、検証、履歴、旧版復帰、合成独立比較|A23 未検証。実測係数の同定・独立評価はBLOCKED|
|アプリ|実画面2D/3D切替、layout_probe、visible_benchmark、ui_probe|60 FPS未達。Tk倍率と実際のOS倍率変更は区別|
|共有・配布|build_release --test 別パス45成功、資料依存7スキップ。配布版でも実C++フォーク搬送成功|同じPC・既存依存を利用。クリーンPC、外部公開、GitHub転送は未実施|
追記。最終版は dist/WRO-Studio-19e57df100d59d1b.zip。全体52件、旧経路14件、合成サンプル5件が成功。配布版は元資料を含まないため7件を除外。A20は3解像度×3倍率×4タブで描画領域を模擬した。旧ZIPの100 mm指令は設定を合わせて103.017 mm。ライセンス表示と未確認項目は13_LICENSESを参照。
## 再監査
- A09/A16 物体位置だけで合格していた区間に車体位置の比較を追加。工具搬送と車体終点は区別して判定する。
- A12/A13/A21 休止後の接触、描画の切り抜き、同一状態、平均とp5を検査する。中央値単独では目標達成としない。
- A01/A02 実寸とCADの不一致、A10/A11 実センサー・関節特性、A23 同期動画は実測待ち。A20のOS倍率全通り、A25の別PC環境と公開許諾は実機動画と独立した未検証項目。
## DEVELOPMENT_SPEC との再照合結果（前掲の旧記録より優先）

|仕様|現状|未実装・暫定対応・検証不足|
|---|---|---|
|3～6、22 競技|マット、色別配置、スコア内訳、休止・復帰を試験|基本競技の近似判定。ブロック単位の破損・国内独自ルール・Extra Tasks・失格は自動判定外。第三者素材の再配布は不可として扱う|
|7～10、13、14 機体・物理|28ソリッド解析、合成パレット回収、アーム・センサー、支持点付きモデル|Seasonの形状倍率、トレッド、支持点、関節拘束、摩擦と反射率は未校正。実機と同一の立体挙動は未検証|
|11、12、15 実C++・経路|7候補の実行と順位付け。43点を維持し車体差149.03→51.16→3.98 mm。終点の干渉検出を追加|車体差5 mm以内で停止。指定座標・角度に完全一致させると今回の最終配置でs26_34と干渉。ほかの押し方で到達不能とは断定しない。曲線自動候補は合成設定限定。現行版4chと旧ZIPの2chを区別|
|16、17 補正と履歴|生成・比較・版管理と合成ホールドアウト、物理版と休止設定を記録|同時点のCAD・動画・ソースがなく実測評価はBLOCKED。学習用と独立評価用の撮影が必要|
|18～20、22 表示・共有|3解像度×3倍率をTkで模擬。ローカルZIPから試験|別PC、実際のOS倍率変更、GitHubでのチーム受信、再配布許諾は未検証。公開は行わない|
|21、22 性能|各60秒、平均124.44/131.93 FPS、軌跡一致|平均60達成。p5は90.65/94.57。60 FPS未満0.17%/0.06%で常時60は未達。別GPUでの性能、GPU負荷率は未検証|
前回の配布版は dist/WRO-Studio-e9dd1f9b66671b4a.zip。別フォルダーで依存を新規導入し C++ 走行も確認。開発環境57件、V7 14件、サンプル5件は全成功。外部の別PCでの検証は含まない。

## Senior 工具の向きと離脱経路の追試

11・12・15 の旧5候補結果を更新。7候補で車体差3.98 mm、暫定43点、工具は搬送中心から52.67 mm（許容60 mm）。指定姿勢 (628,145,π) ちょうどでは工具と干渉するが、実停止時は離脱。5 mmは車体の回帰試験基準。配置限定のシミュレーション結果で実機精度は未検証。

## 2026-12-24　画面更新と配布確認

C++工具搬送中のTk更新は平均97.81 FPS、p5 85.57、60未満0.44%。常時60は未達。最新版 dist/WRO-Studio-41586657c64a1904.zip を同一PCで展開し合成搬送を確認。開発環境58件成功。配布物では48件成功、10件スキップ。

## 工具搬送の再確認

11・12・15は9候補。目標、半径、採点不変で暫定43点、24.155秒、工具差50.507 mm、車体差4.919 mm。5 mmまでの余裕は約0.081 mm。実機での再現性は未検証。

21・22 短縮案は平均124.64 FPS、最長21.06 msで常時60は未達。Windows配布版 dist/WRO-Studio-b64e1b69db1dc139.zip 展開試験済み。別PCは未検証。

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

## 統合改修の受入再判定

WRO_STUDIO_REWORK.md の番号で再整理。以前の同番号とは別。Windows x64、MSVC 2019、MOTION d43dae1。PASSは記載した範囲に限定。

|項目|判定|根拠と制限|
|---|---|---|
|A01|PASS|test_example、通常UIでサンプル実行・停止・リセット・再実行。配布版のC++は独立した導入確認用|
|A02|部分 / BLOCKED|Senior実コース2経路完走。報告の22は当該制御版の定義0〜21に存在せず再現不能。入力注入では停止と記録を確認。報告時の制御版・2点・ログが必要|
|A03|部分|フォーク搬送・解放PASS。報告時の22の原因はA02と同じく未特定|
|A04|部分|docs/14_V7、Node 14件、固定点経由のUI走行。旧版全操作・全データ互換は未確認|
|A05|部分|course_ui_probe.py 通常と --changed、両部門で開始姿勢・経路を変更。test_routeで障害物等。フォーク5候補とSenior8候補を実比較。通常Senior最上位は43点、車体51.16mmで5mm未達|
|A06|部分|Senior 88件、単体接触・バリア衝突・実マットADCを検証。公式点との一致は未確認|
|A07|部分|Junior 27件、複合形状、単体接触、シャッフル。汎用関節は合成試験。暫定採点30/117/230と部分展示・バリアを確認。実審判と可動特性は未照合|
|A08|PASS|test_ui 7件、視点往復と座標、実画面で回転・編集|
|A09|部分|display_probe.py、同じ視点の解像度比較。f263b9dの実画面4走で60未満0回。長時間・別端末は未確認|
|A10|部分|機体単体表示、独立選択、保存復元・補正試験。同一視点で切替、中心差0、片側118.32mmの差。取付位置未確認|
|A11|部分|シード再現、実画面シャッフル・リセット。Juniorの粒の範囲は暫定|
|A12|部分|VS CodeでRobotとprogram.hを開いた。別PC未試験|
|A13|部分|2019で生成実行、異常9、コンパイル失敗。未導入・検出失敗・18系は模擬のみ|
|A14|部分|test_packages、test_cad、サンプル5形式。外部参照部品・暗号化.io等は対象外。競技資料は再配布除外|
|A15|BLOCKED|同一PC別フォルダでZIP ec7ba2cd802c34fd検証済。別PC未試験|
|A16|BLOCKED|合成補正のみ。実動画と対応するC++・機体情報が必要|

A09追試。回帰専用17.77度で24.140秒、暫定43点、車体4.8901mm、工具50.1923mm。平均124.45 FPS、60未満1回。旧走行比で改善したが常時60は未達。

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
