# DiffDrive Studio V6

Windows: ZIPを展開し、旧版のサーバーを終了、start.bat をダブルクリック。ブラウザーで http://127.0.0.1:3000/competition/ を開き、Ctrl+F5。Python 3が必要。従来のプロジェクトをJSONへバックアップしてから更新してください。

生成コードに動作単位の位置コメントが自動で付きます。設定 > ロボット > 「後進よりライン復路を優先する追加時間上限 秒」で安定性重視の復路選択を調整できます。初期値2.5秒、0で新しい優先処理を無効化します。経路固定と新しい候補が矛盾する場合は固定を解除してください。実機API・ライン検知の校正は従来どおり必要です。

テスト: `node --test tests/engine.test.mjs` (Node.jsがある場合)。その他の操作はREADME-STUDIO.md、README-STUDIO-V3.md参照。レビューはREVIEW-STUDIO-V6.md。
