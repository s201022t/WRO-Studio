# 既存資産の取得状況（2026-12-23）
## 取得・閲覧済み
- 初回WRO技術解析レポート 18,311 bytes。references/01として同梱。後日取得のJS/HAR解析は03を優先。
- WRO2027_CODEX_REVIEW_05.txt 12,576 bytes。references/02。対象コミット767f777f2a457501df67eba83f04f80841ee05e5の静的レビュー、実機未試験。
- MotionPIO.zip 18,626 bytes SHA256 fba5e587a58179f504b31ff34c294b8b3edb00ef9a5bbf157cc94e110553c88e。README/ini/ファイル一覧確認。旧計測用Passive/AutoFF、Bridge、PC解析。過去記録のビルド成功は今回再試験していない。専用測定走行は本アプリ必須でない。
- https://github.com/s201022t/WRO2027 mainのrepo情報取得。現行のRobot/platformio.ini、Robot/include/program.h、README.md取得。blob SHA e259bd512177fed98e131df7ad11c42c416e54b8 / 9e265cb454577fc984fc8050e3d5afb8b8053534。リポジトリ全量をclone/buildしていない。MOTION現行仕様はdocs/04へ。読み取りのみ。Codexは実作業環境で全体取得し使用権限とcommitを確認する。
- DiffDrive-Studio-WRO2027-V7.zip 3,992,948 bytes SHA256 0d895135eada24a448e7bd2795861fee0ac20a1d149f19ba4e970ce031d53e34。Libraryから取得、ZIP内容、README-STUDIO-V7.md、REVIEW-STUDIO-V7.md、package.json、competition/engine.mjs とmotion-library.mjsのエクスポートを確認。旧競技モードはPython start.bat→localhost:3000/competition/。React/Vite側別実装あり。アプリ現行動作・全コード監査は未実施。
## V7再利用の具体点
competition/engine.mjs: world/local（旧座標前方+Y/右+X、右旋回正）, validPolygon, overlap, footprints, safe, connect, search, plan, codeFor, renderCode。motion-library.mjs: segmentsFor, motionCandidates, motionPose, motionPolyline。map-graph.mjs, graph-worker.mjs, worker.mjs、linegraph/sim。src/cad/cadParser.ts,topDownProjector.ts。旧V7の座標変換とWRO2026 PWM1–255/API生成をMOTION profileへ変える。playbackは不要。旧エンジンは幾何予測であって実制御実行ではない。
READMEによる試用4関数 arc/shift/tank_turn/cornerは実機未実装。連続曲率、全体最適化は未実装。旧報告では41/41テスト、実HTTP試験は管理制限で未完。推定33.2459→15.8185秒は実機時間ではない。node --test tests/engine.test.mjs tests/v7.test.mjs を再実行して回帰を確認する。
## ソース提供
V7 ZIPにWROマット画像、第三者WASM、依存物が入っているためこの引継ぎZIPには丸ごと再配布しない。ユーザーの既存資産として別途展開してCodexフォルダに提供する（Libraryファイル名：DiffDrive-Studio-WRO2027-V7.zip）。MotionPIO.zipは旧測定用なので必須でない。現在のMOTION repoを優先。参考シミュレーターのソースrepoは未発見、無断流用不可。取得した公開JSは静的調査資料に限る。
