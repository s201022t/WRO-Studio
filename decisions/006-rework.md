# 統合改修の判断

開始時 main、origin/main とも dcfcc5d。WRO_STUDIO_REWORK.md と利用者の最新指示を優先する。既存Tk・ModernGLと物理プロセス境界を維持し、実測で判明した描画範囲の無駄と操作上の不足を個別修正する。外部VS Code起動と本リポジトリへの通常pushは最新指示に従う。
異常番号はd43dae1の列挙順に基づく。未知の22を正常化せず停止する。直近512周期の入出力と実行条件はGit除外の.build/diagnosticsでのみ扱う。試験は信頼済み制御ヘッダーを照合した後、生成したソースごとに実行する。
0928160から固定ドットを任意のproject v1拡張として保存。V7の左下原点を維持。./python.cmd -m unittest test_route test_ui と test_dots は計16件成功。./python.cmd course_ui_probe.py は固定点に吸着後2点走行、Senior 8.677秒、Junior 5.022秒で5 mm以内、合成フォーク10.090秒で解放。次は汎用搬送探索と機体表示。
d6ec637から旧工具動作列をregression_routes.pyに隔離。./python.cmd mission_probe.py は回帰専用で43点、車体4.919 mm、工具50.507 mm、24.155秒。通常探索の実績と区別。汎用案は物体の外形・搬送軸・接触位置・離脱・明示済みアームの時点から試走。Seniorの旧配置では直線5案のみで同等精度未達。./python.cmd -m unittest test_season test_route は25件成功。承認済みMOTIONのpass経由直進で200 mmに対し200.052 mm。次は機体単体表示・独立選択。
6826329から機体単体表示・90度回転を実ウィンドウで確認。./python.cmd -m unittest test_ui test_season.JuniorShuffle は7件成功。Juniorは5色中4色と粒10個を20シードで再現。CAD新規変換は倍率1、旧資産を上書きせず。VS Code検出済み、起動は未検証。次は初回走行と配布、実コース再試験。
ab31e28から初回直進制御を独自sample.cppに分離。ローカルの配布ZIPのみMSVC /MDでコンパイルしSHA256を固定。ソース版は内蔵Python。最初の停止試験はイベント処理順が原因で失敗し、開始直後に停止予約するよう修正。./python.cmd build_release.py --test 68件中57成功、11件資料依存スキップ。release_probe.pyで同一PC別フォルダーの再ビルド照合とフォーク完走。別PCは未検証。次は競技物体の定義とUI再試験。
e268aaaから物体の表示資産と衝突を分離。OBJ、自己完結.io、重心、反発近似、回転・直動関節を追加。./python.cmd -m unittest test_cad test_packages test_ui test_world 34件成功。未同梱部品・暗号化.io・外部材質は拒否。実物の可動機構との一致は未検証。次は複数姿勢の実UI再試験。
b183acaから ./python.cmd course_ui_probe.py --changed を実施。180度開始、シャッフル後Senior 2146259322は7.666秒、Junior 1076270256は5.298秒で2点完走、各5 mm以内。MSVC2019。VS CodeでRobotとprogram.hの起動確認。表示4724×2286、センサー2362×1143、異方性8倍、機体4x MSAA。実画面で下部がタスクバーと重なったためDPI対応・最大化で修正、再確認。layout_probe.py は3倍率3解像度で完走。次は最終コース性能・配布の再試験。
ad8b140から使用動作の追加・除外と保存、比較詳細を実装。./python.cmd -m unittest test_route test_ui test_example 22件成功。./python.cmd integrated_probe.py --live --delivery --timing は高精細化直後平均110.76 FPS、60未満20回。頂点照明と角度別異方性に変更後124.49 FPS、最長17.123 ms、60未満1回。常時60未達。次は最終試験と仕様照合。
bd19a55からWindowsで ./python.cmd ui_probe.py と control_probe.py 成功（通常実行経由に修正、異常9も検出）。course_ui_probe.py 通常と --changed 各PASS。Senior 8.677/7.666秒、Junior 5.022/5.298秒、変更時seed 801838188/1259719240、全て5mm以内。フォーク10.090秒、物体1.0mm・車体0.19mm、解放済。display_probe.py 同じ983×702視点でマットだけ低解像度と高解像度を比較、.build/comparison に限定保存。90度操作各1回20.08/21.78ms。次はMSVC検出と全回帰。
ac64992からMSVC検出を両ProgramFilesで比較。2019実検出、18系併設・別フォルダ・未導入・検出失敗を模擬。test_seasonで実マット黒白ADC、単体配置した3工具・タイル・Junior接触PASS。セメント中央衝突の初期仮説はFAIL、高さ9.6mmが中央下を通過し左車輪では衝突する両条件を確認。./python.cmd -m unittest 75件、tools/validate_examples.py 5件、node --test legacy/diffdrive-cad/tests/v7.test.mjs 14件成功。次は配布版再生成。
f492cfdから機体プレビューに投影影を追加。./python.cmd -m unittest test_ui 7件成功、display_probe.pyで両部門の影を確認し90度20.27/20.93ms。integrated_probe.py --live --delivery --timing は24.155秒、暫定43点、平均124.86 FPS、最長15.847ms、60未満0回（単発）。build_release.py --test は75件中13件資料なしで除外、release_probe.py で28efa573c204946b版再ビルド一致と展開走行10.090秒。次は回帰経路の調整検証。

回帰例は13ab9c9と同じ採点・目標で比較。17.78度より7ms遅い17.77度を車体位置の余裕で選び、旧例も維持した。時間・両誤差・終了時非接触を --timing で検査。固定列は通常探索やZIPには入れない。
abbc63fからJunior暫定採点を画面・走行記録に接続。./python.cmd -m unittest test_season.Season.test_junior で初期30点、部分117点。満点配置が塔の跳ね上がりで205点となる不具合をJunior接触拘束の緩和で修正、2秒後230点。部分展示とバリア移動確認。course_ui_probe.py --changed はSenior 2012030078 7.666秒28点、Junior 888854781 5.298秒30点、記録一致。公式照合は暫定。
42453edから ./python.cmd integrated_probe.py --live --delivery --timing。Tk画像再利用後は記録開始時20.33ms、最終描画待ち追加後も開始時918×352転送等で60未満3回。走行中だけ物体の変位を0.1画素まで累積し終了時に反映。再測定平均124.48 FPS、最長15.331ms、60未満0回。描画指示・読戻し・転送最大2.11/3.82/5.81ms。43点24.140秒維持。test_ui 7件成功。単発のため継続測定。
83fb78cから原寸CADの別登録と衝突表示を追加。./python.cmd -m unittest test_cad test_ui 13件成功。display_probe.py で両部門の機体リストから原寸を選択し切替。視点・物理状態不変。旧倍率版180×158×95に対し原寸416.64×238.19×94.98、中心差0、片側最大118.32mm差。未確認の取付位置を決め打ちせず物理は維持。画像は.build/comparison限定。
5d633f4から把持・搬送・離脱を含む複数点の汎用探索を追加。./python.cmd course_ui_probe.py --carry でUIから承認済みMOTION d43dae1を比較。フォーク5案中3成功、選択再実行9.716秒、搬送差4.9mm・車体差0.13mm。Senior通常探索8案中6搬送成功、最上位43点18.81秒・工具28.4mm・車体51.16mmで車体5mm未達。回帰専用案は不使用。-m unittest 77件、tools/validate_examples.py 5件、V7 14件成功。
28d1c24から全コースで車体5mm以内なら搬送誤差を優先。./python.cmd course_ui_probe.py --carry 再試験でフォーク1.0mm案を首位、不成立の実行拒否、Senior 51.16mm圏外表示を確認。工具回帰の再測定は平均124.90 FPS、最長16.530ms、2回連続60未満0回。
e38e58dからJunior石畳境界を矩形から印刷図の折れ線近似へ変更。./python.cmd -m unittest test_season.JuniorShuffle test_season.Season.test_junior 3件PASS。茶色領域の上端試験は緑地の座標を指定したため初回失敗し印刷図と照合して補正。青線と来場者枠を除外、赤バリア下を含む。
