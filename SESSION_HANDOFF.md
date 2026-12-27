# 最新の再開位置

## ユーザー指摘への直接修正（51fb08aの後）
Senior初期表示・固定ドット永続化・経路編集のチェック不要化・一部画面の同一ウィンドウ化・新規設計例機体・V7の既存グラフ経由を実装。TEST_RESULTS冒頭参照。次はWindowsの実画面で再起動後のドット、4目標のライン生成、別PCの異常22を再現。新機体は未校正。現行MOTIONの信頼確認を迂回しない。

## 走行時間優先（e1ffeafからの差分）
git log -1 と TEST_RESULTS 冒頭を参照。./python.cmd tools/quality_gate.py --scope drive で通常機体とV7の予測比較。優先は同じ6経路を承認済みMOTIONで5/10%試走し、成立・終点差・接触を確認して時間を比較すること。5e5ed2d6と42cce79eの不一致が続く間は実行しない。別PCの異常22も未再現。次の独立項目はA10左側の部品照合。

## Windows 再開位置 2026-12-27（ad78a56からの探索・UI修正）
最新差分は git log -1 で確認。通常探索の一括実行と右欄スクロールを検証済み。次は ./python.cmd display_probe.py で標準機体左側の分離部品を確認し、import_season.py の配置と元資料を照合。物理寸法の推定変更は禁止。
MOTION＋runner.cpp は 5e5ed2d6、承認版42cce79eと不一致。承認版がある環境で ./python.cmd tools/quality_gate.py --scope e2e --trusted-motion を再試験し工具離脱・接触を比較。異常22発生版、別PC、動画、原寸CAD未確認。

## 現在の再開ポイント（2026-12-27 ハーネス整備）
基準main: 6ac9eece392d。新しい開発入口はAGENTS、仕様索引docs/15、品質ゲートdocs/16、UI規約docs/17。下の記録は旧履歴。
- portable 4ゲート成功（Linux）。Windows/MSVC/GUI/GPU/実機は今回未実施。新しいUIトークンの確認は静的のみ。
- 次: Windowsで `python.cmd tools/quality_gate.py --scope ui --scope visual`。次に `--scope route`、信頼済み制御版・公式ローカルデータがあるPCで `--scope e2e --trusted-motion`、`--scope performance`。不足条件はBLOCKED。
- 優先修正: 異常22の別PC再現、一般経路の時間・ライン/カーブ利用・工具離脱、サンプル機体の改善。固定回帰の成功を一般化しない。
- リモートと自分の差分を確認して通常push。独立レビューは未実施。


main。git rev-parse --show-toplevel、git status -sb、git ls-remote origin refs/heads/main で照合する。以下の旧記録は時系列の履歴。最新の受入判定は docs/10_ACCEPTANCE_STATUS.md の「統合改修の受入再判定」。

最新アプリは f263b9d。配布版 dist/WRO-Studio-ec7ba2cd802c34fd.zip は同一PCで展開確認済み。Gitに資料・画像・ZIPは含めない。試験は ./python.cmd を使用。

- course_ui_probe.py --carry で汎用比較。合成フォークの把持・解放は成功。通常Seniorの最上位は暫定43点・車体51.16mm、指定位置で工具と干渉する。次は接触後の工具姿勢から干渉しない離脱方向を絞り、同じ工具目標・車体目標で比較。試験専用の regression_routes.py を通常探索に混ぜない。
- integrated_probe.py --live --delivery --timing は回帰例で43点、24.140秒、車体4.8901mm、工具50.1923mm。course_ui_probe.py --junior と --changed も含む直近4走は60未満0回。WindowsのTk idle間隔。連続負荷・異なる端末は未保証。
- display_probe.py で原寸CADと衝突を比較。片側118.32mm差。実装済みのJunior暫定採点は印刷図境界と実審判で相違し得る。異常22の発生版、動画、取付寸法、別PCは未入手。

## 初期状態（履歴）
更新日：2026-12-23 JST
現在：仕様ZIPを作成。アプリ実装未着手。
次の1手：T01。作業ツリー・利用可能な既存資産・技術選定を確認して進める。
ブランチ：未指定。現在の作業ブランチを維持し、不要なPR/branchを作らない。
完了：仕様・スキーマ・合成サンプル作成。
未完：アプリ全機能、Windows実機、物理・実機精度の検証。
再開時に追記：変更ファイル、直近テスト、失敗原因、決定・根拠、次の実装手順、未解決事項、未コミット差分。

## 2026-12-23 22:43 JST
利用者確認済み C:\Users\dench\Documents\work\WRO-Studio main。未コミット。git status -sb と git diff を確認。packages.py、test_packages.py、requirements.txt、.gitignore、decisions/001-local.md を追加し tools/validate_examples.py の文字コードを修正。試験は TEST_RESULTS.md。PowerShell で $env:PYTHONPATH='.deps' を設定し & "$HOME\AppData\Local\Python\pythoncore-3.12-64\python.exe" -m unittest で再試験。次は T01 の ../WRO2027/Robot/include 依存調査と MSVC ホスト適合試験。信頼確認前に外部ソースをビルドしない。T02 部分実装、T03以降未着手。
22:47 host.py runner.cpp winjob.py world.py probe.py test_job.py test_world.py を追加。T03/04部分実装。次はUI接続と低速合成条件の閉ループ試験。承認範囲は decisions/002-host.md。
## 2026-12-23 22:51 JST
T05/06/08 部分実装。start.cmd、studio.py、route.py、route.mjs、route_probe.py、test_ui.py。V7 competition/engine.mjs をそのままNodeから呼ぶ。実行は python -X utf8 route_probe.py。成功条件と制限は TEST_RESULTS.md。次はプロジェクト内の生成ソースと補正の紐付け、個別パッケージ読込、接触モデル。全変更は main 上未コミット。
## 2026-12-23 22:55 JST
T02/T04〜T08継続。contacts.py records.py ui_probe.py を追加。平面矩形の押し出しと壁、機体/フィールド/補正の個別入出力、寸法・配置とseed変更、補正比較・適合検査、.wrun 出力。次はサーボ・3D接触とCAD。アプリは start.cmd。オフライン試験は既存 .deps と Python 3.12、Node 24、MSVC2019。機体を変更してもホスト合成係数は固定。実機設定/リポジトリには変更なし。
23:02 JST SceneをMuJoCoに変更、CADと仮想サーボに対応。decisions/003-scene.md参照。次はA22と最新UI再試験。
23:06 A22 完了。verify_firmware.py にて d43dae1 固定版の許可済み二種ホスト試験とmotion2350ビルド。ツールは .build/pio 内、再配布禁止。次はタイヤ力・センサーと異常試験。
## 2026-12-23 23:28 JST
main・既存差分維持。Studioは start.cmd で起動。docs/09_USAGE.md、docs/10_ACCEPTANCE_STATUS.md と decisions/004-validation.md 参照。タブ式UI、V7検索と候補走行比較、状態復元、立体動力学、CAD、補正比較、走行記録、全32件前後の自動試験群を追加。試験用コードは承認済み d43dae1 固定。実機と外部送信は操作していない。次は最終再試験と残件の確認。実機走行動画は作業ツリーにない。
## 23:29 JST 最新
全体試験33件・V7 14件・サンプル5件成功。UI統合試験も完走。現在の main の未コミット変更を保持、実行中の試験プロセスなし。操作は docs/09_USAGE.md、証跡は docs/evidence/studio-route.jpg と TEST_RESULTS.md。再開時は git status -sb、git diff --stat の後 docs/10_ACCEPTANCE_STATUS.md の残件を参照。次は複雑場面と150%DPIの計測、ライン網経路・曲線の校正条件の検証。実機検証には同一ソースと独立走行動画が必要。外部への再配布は権利確認前に行わない。
## 2026-12-24 02:48 JST
main ed9a28f。AGENTS更新。git rev-parse --show-toplevelを使用。local-data は非共有、python -X utf8 import_season.py で生成。python -X utf8 senior_probe.py にて43点（暫定）を確認。次は搬送UIと配布準備。PYTHONPATH=.deps、Python3.12、詳細はdecisions/005-spec.md。別プロジェクト変更なし。
配布試作 build_release.py --test、V7なしの場合 portable.mjs。次は汎用生成・独立検証と搬送経路。
mission_probe.py、junction_probe.py、layout_probe.py成功。season-components.wrobot は28ソリッドを付帯。最新ZIPの再生成は ./python.cmd build_release.py --test。
## 最新　統合仕様ローカル検証後

main の作業ツリーに保存。コミット・外部送信・実機操作なし。実行中の試験なし。リポジトリルートで git rev-parse --show-toplevel、git status -sb、git diff --stat を確認し TASKS.md 冒頭と docs/10_ACCEPTANCE_STATUS.md 末尾を参照。以前の初期ログよりこの項目を優先。

- 起動は start.cmd。local-data/senior.wproject、junior.wproject、delivery.wproject、season.wrobot、season-components.wrobot、archive.wrobot、examples/fork.wproject を用意。公式資料由来データと画面証跡は非共有。実画面は local-data/senior-2d.jpg と senior-3d.jpg。
- ./python.cmd -m unittest 52成功。./python.cmd integrated_probe.py は許可済み d43dae1 の固定ハッシュで4件成功。./python.cmd build_release.py --test と ./python.cmd release_probe.py dist/WRO-Studio-19e57df100d59d1b.zip を確認。以前の試作ZIPは配布対象外。再ビルド後は出力された新しい名前を使用。
- 実機精度試験は動画と同じ版の資料が揃うまでBLOCKED。入手後は docs/12_AI.md の独立走行による holdout を最初に実施し、車体終点差、センサー高さ、輪径、支持点を照合する。別PCが利用可能になったら新規展開し setup.cmd → environment.cmd → start.cmd で検証。配布権の未確認部分は docs/13_LICENSES.md。外部公開なし。
## 再監査中
MuJoCo 3.8.1を作業コピーの.depsへ導入。再開時は ./python.cmd -m unittest と ./python.cmd integrated_probe.py で補償試走・旧経路を確認。visible_benchmark.py --senior は単独計測する。試験用 .build の内部スクリプトは再配布しない。
## 最新　搬送と性能の追試終了

mainで差分維持、試験プロセス終了。旧配布物より dist/WRO-Studio-e9dd1f9b66671b4a.zip を優先。初回・更新時は setup.cmd、起動 start.cmd。「工具搬送例」→「経路検索」→「候補の走行比較」→「生成して実行」。MuJoCo 3.8.1、実行用コードは隣接WRO2027 d43dae1。条件は TEST_RESULTS.md 末尾。旧環境149.03 mm→新環境元経路124.3 mm→補償後51.16 mm。暫定43点。60秒平均2D 64.20 / 3D 74.22 FPS。継続時は ./python.cmd mission_probe.py と ./python.cmd integrated_probe.py。次の経路研究では終点で工具が車輪と干渉しないよう工具の向きを変える別進入経路を検討する。元目標・採点を維持。別PC・実機資料の未検証項目は docs/10_ACCEPTANCE_STATUS.md に集約。公開・実機操作なし。

## Senior 工具の向きと離脱経路の追試

前節の51.16 mmを更新。./python.cmd mission_probe.py で3.98 mmを再現。候補比較から斜め後退・再進入を選択。次は visible_benchmark.py --senior と integrated_probe.py、配布試験。旧ZIPにはこの変更なし。

## 2026-12-24　画面更新と配布確認

main、最新 dist/WRO-Studio-41586657c64a1904.zip。工具43点、車体差3.98 mm。実行中平均97.81 FPS、常時60未達。全試験終了。再開は ./python.cmd integrated_probe.py --live --delivery --timing で下位フレームの計測、./python.cmd visible_benchmark.py --senior は単独で実行。実機・別PC・公開に関する制限は受入表参照。

短縮案を実装。./python.cmd mission_probe.py 合格。次に integrated_probe.py --live --delivery --timing と配布物を確認。

main、最新 dist/WRO-Studio-b64e1b69db1dc139.zip。短縮案24.155秒、43点、工具50.507 mm、車体4.919 mm。試験終了。./python.cmd mission_probe.py で9案を再比較。./python.cmd integrated_probe.py --live --delivery --timing は短縮105 mm案のみ。次は60 FPSを下回った9区間の再計測と別PCでの確認。実機未検証。

viewport.py の帯高変化対策、test_ui、integrated_probe.py の区間別計測を実装。工具の新経路を探索中。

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
