# WRO Studio 開発タスク

## 現在の品質改善（2026-12-27）
- [x] REWORK-A04/A05 通常機体の円弧・S字・ライン・前進連結、5/10%候補、V7同条件の探索・予測比較。
- [ ] REWORK-A04/A05 承認版で同じ経路のMOTION試走時間・接触・終点差を計測。速度別に成立性を確認。
- [x] REWORK-A04/A05 合成3例で候補を維持し起動を集約。A09 右欄のフォーカス追従とホイールを検証。
- [ ] A10 標準機体の左側に離れて見える部品を元形状・変換と照合。
- [x] DEV-HARNESS: 仕様索引・短い入口・既存試験のscope化・共通UIトークン・Skills・CI定義を整備、portable確認。
- [ ] REWORK-A02/A03: 別PC異常22の再現と原因修正。
- [ ] REWORK-A04/A05: 一般探索のライン/カーブ/連続動作、速度・精度の改善。
- [ ] REWORK-A09/A10: 実画面で新トークンの検証、UI操作・サンプル機体改善、独立レビュー。
- [ ] BASE-A21/REWORK-A15/A16: 性能・別PC配布・動画補正の実測。


## 統合改修の優先残件

- [x] Senior・Juniorの2点経路を2姿勢で試験。フォーク解放、固定ドット、単体表示、シャッフル、配布ZIP、実画面比較を検証。
- [x] 目標・採点を固定し、回帰経路で暫定43点、24.140秒、車体4.8901mm、工具50.1923mm。
- [x] Junior暫定採点、積み重ね安定化、CADと衝突形状の比較、複数動作の搬送比較、最終描画負荷の分散。最終試験4走は60未満0回。
- [ ] 汎用探索でSenior工具の車体差51.16mmを縮小。長時間の表示安定性、旧データ互換と境界判定の確認を継続。
- [ ] BLOCKED 異常22発生版とログ、実動画と機体実測値、別PCでの受入。詳細は docs/10_ACCEPTANCE_STATUS.md 末尾。


## 2026-12-24 統合仕様の現状

|対象|状態|確認内容|
|---|---|---|
|0 / T01|確認済み|main、ルート、方針、機密項目調査。公開権は別判定|
|1 / T05|実装・暫定判定|Senior 88物体、Junior 27、乱数・採点・リセット、docs/11_SEASON.md|
|2 / T04|実装・暫定機体|Season.step 28ソリッド、変換、関節、仮寸法。実測照合はBLOCKED|
|3 / T03|ホスト確認済み|d43dae1 実行、別系統ZIPの仮想 HAL、停止、子プロセス回収|
|4 / T04|合成・区間試験済み|フォーク回収と配置、Senior工具搬送、球・バリア、支持点付き車体|
|5 / T06|実行確認済み|直線、後進、円弧、S字、ライン網、動作後の外形、生成と比較|
|6 / T02|入出力確認済み|汎用領域、5形式、生成依頼文、検証CLI、合成例|
|7 / T07|合成確認済み|独立比較、履歴、復帰、条件照合。実動画と撮影時コード不足でA23 BLOCKED|
|8 / T05・08|動作確認済み|実画面切替、Tk倍率、表示範囲。60秒平均60 FPS達成、常時60未達|
|9 / T08|同一PC確認済み|dist/WRO-Studio-e9dd1f9b66671b4a.zip 別フォルダー展開、現物配布・別PC未検証|
|10 / T09|ローカル試験済み|TEST_RESULTS.md と docs/10_ACCEPTANCE_STATUS.md。外部条件は未検証のまま保持|

次の実測には同時点のCAD・機体寸法・ソース・撮影時刻付き通常走行動画と独立走行が必要。別PCのクリーン試験、第三者素材や外部依存物を含む再配布可否は未確認。GitHub公開・実機操作なし。

## 初期台帳と経過（履歴）
- [ ] T01 既存資産確認、技術選定、依存・ライセンス
- [ ] T02 スキーマ/インポート・プロジェクト保存
- [ ] T03 実C++ホスト実行とHAL、停止
- [ ] T04 動的物理、2輪・4センサー・サーボ、リセット
- [ ] T05 3D/2D共通状態、フィールド・操作
- [ ] T06 V7経路探索統合・実API生成・即実行
- [ ] T07 動画由来機体/補正ファイル、適合・比較
- [ ] T08 日本語UI整理、Windows起動/配布、オフライン
- [ ] T09 全受入試験、ライセンス、実機未検証一覧、利用手順
完了のチェックは実装と関連試験の証拠が存在する場合のみ。
T01 調査中（decisions/001-local.md）、T02 読込・別名保存の基礎試験済み。残りは参照整合・版管理・UI接続。
T03 MSVC実行・停止とT04左右輪・ADC初期試験済み。制御Timeoutあり。詳細 decisions/002-host.md。
T05/06/08 部分実装。日本語UI、V7直進・旋回検索から生成・ホスト走行を確認。T07未完。
T04 平面接触、T07 合成補正切替、T08 個別入出力まで。残りは立体動力学、サーボ、CAD、API範囲拡張、性能・安全・互換試験、Windows配布。
T04 立体接触・4関節、T05 投影・CAD、T09 動作検証を継続。エンドツーエンド再試験、A22の信頼確認中。
T09 A22 ホスト2件・ファームビルド成功。実機A23は未検証。
## 23:28 JST
実画面操作で4タブと経路候補を確認。T01〜09 の判定は docs/10_ACCEPTANCE_STATUS.md。実機動画未入手、複雑場面と配布確認未了。既存未コミット差分維持。
23:29 JST 33+14+5成功、UI統合確認。外部配布・実機精度の合格判定は保留。全件の個別状況は docs/10_ACCEPTANCE_STATUS.md。
## 再監査と性能・搬送の再検証
- [x] DEVELOPMENT_SPEC.md 5、9、12～22節と受入表を再照合。A09、A16、A21を重点再試験。
- [x] 工具押しで左輪と底板が接触。目標変更なしで補償候補を比較する実装。MuJoCo休止機能と採点の分離、CAD縮小表示を追加。
- [x] フル時間計測、全候補実行、退行試験、配布物の更新。実機精度は引き続き未検証。

再検証後の優先事項は docs/10_ACCEPTANCE_STATUS.md 末尾を参照。5候補中最小の車体差51.16 mm、暫定43点。実機との精度照合はBLOCKED。

## Senior 工具の向きと離脱経路の追試

- [x] 目標・採点不変で斜め進入、水平押し、斜め後退と再進入を追加。7候補中2件が暫定43点かつ車体差5 mm以内。
- [x] 描画差分の領域転送と全描画との画素一致試験を追加。

## 2026-12-24　画面更新と配布確認

- [x] Senior実行の同期改善、差分描画、比較と配布検証。
- [ ] 常時60 FPSは未達。工具搬送実行で60未満0.44%。実機照合、別PC、権利確認は未検証。

- [x] 工具43点・車体5 mm以内のまま29.369→24.155秒、搬送差52.666→50.507 mm。旧候補維持。

- [x] 最終姿勢の先行表示と走行前のメモリ回収、配布試験。
- [ ] 常時60 FPSは未達。短縮経路で9回超過。

- [x] 旧短縮経路の9区間を特定して全幅転送を解消。別区間の到着遅延は引き続き計測。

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
