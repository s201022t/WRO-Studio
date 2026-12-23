# 詳細アーキテクチャ（提案。技術選定はCodexが検証）
Windows向けローカルデスクトップアプリを推奨。候補：TypeScript UI + Three.js / Rapier（公式配布）+ デスクトップホスト（Tauri/Electron等）+ ネイティブC++ランナー。既存V7の技術を確認して選ぶ。UI・描画・物理・C++・最適化を分離し、テストで差し替え可能にする。UIは独自デザイン。
```
UI (日本語) ─ ProjectService ─ FileStore / SchemaValidator
    │            │
    ├─ SceneRenderer 3D/2D ← WorldSnapshot
    ├─ RuntimeController ─ FixedStepEngine ─ RigidBody/Contacts
    │                           │             SensorModel/ActuatorModel
    │                           └─ IPC ─ C++ runner ─ same control core / simulated HAL
    └─ RouteService ─ geometry search ─ robust candidates ─ headless FixedStepEngine
                    └─ CppGenerator ─ build+run (同一ランナー)
```
## 推奨ディレクトリ
apps/studio (UI)、packages/domain (単位/型)、packages/importer、packages/sim、packages/planner、packages/cppgen、native/runner、native/hal、tests/{unit,integration,e2e,fixtures}、docs/decisions、assets/owned、examples。依存を固定しCIでビルド/テスト。契約の変更はschemaVersionと移行試験。
## 実行ステート
idle→building→running→finished/error/stopped。停止はキャンセルし子プロセス回収、UIを固めない。リセットは実行を終え、初期スナップショットから剛体(姿勢/速度)、関節、センサ、モータ、時計、RNG、制御プロセスの状態、軌跡・採点を再初期化。シャッフルは別操作、同一seedは同一配置。再実行は同じ初期状態（変更した場合は明示）。ファイル編集は次回Runで読込み、入力ハッシュとビルド情報を記録。実行中の変更は反映しない。
## 固定ステップ
提案physics dt=1/120s、必要なら物理サブステップ。制御周期は実ファームに合わせ独立仮想時計でスケジュールし、10ms等を決め打ちしない。周期の端数は累積で処理、描画FPSは物理時間に影響させない。HAL読み取りは同一tickのセンサ、出力は次の物理更新までホールド。sleep/timeは仮想時間。C++の実時間待ちやハードウェアスレッドは隔離。乱数はseed、演算順固定。同一ビルド/環境での再現性と異環境の数値許容差を別扱い。
## 物理・センサ
理想式（内部右手系、+X前方,+Y左,+Z上、反時計回り正）：v=(vR+vL)/2, w=(vR-vL)/track。姿勢積分は弧または小刻み。実ファームの時計回り正は境界で反転。径62mm周長194.779mm、500mm直進924.13°、90°その場回転は左右±133.52mm（±246.77°）。これらは理想値。
動的ボディ・衝突形状・質量・慣性・重心を表示メッシュと分離。車輪接地点に力・制動・摩擦制限、滑り、左右非対称、電圧依存、デッドゾーン、時定数を実装。実機由来のモデルが無ければ合成/暫定と表示。反力、壁・物体のCCD、押し/持ち上げ/落下/挟み込みをテスト。動的接触に矛盾する瞬間移動は禁止。車体位置を直接強制する簡易モデルを使う場合は探索専用と明記し、最終走行は動的モデルで確認。
エンコーダは左右実軸回転と分解能・符号、滑りで位置との差を表現。IMUは角速度/角度とバイアス/ノイズ/遅延。ラインセンサーは車体変換した各座標と高さ・照射幅でマット反射率をサンプリング、ADCレンジ/白黒校正・ノイズ・更新周期を適用。色画像のRGBを無条件に実反射率と同一視しない。サーボは角度/連続回転の区別、範囲・速度・遅延・トルク・関節コライダー。根拠ある場合のみ保持力をモデル化。物体を魔法の固定で掴ませない。
## 2D
同じWorldSnapshotを真上から表示。描画メッシュや影を無効化し、輪郭・センサ・軌跡・障害物を描く。物理は同一。探索内部では2D占有マップ/ポリゴンで高速化し、最後に3D/同一実行系で再検証。2D表示で物理自体が速くなる保証はない。
## データ/安全/性能
内部APIのみ（クラウド不要）。メッセージはversion/runId/tick/seq。保存先はユーザー指定。ZIP展開制限・相対パス検証・CRC/hash・アトミック保存。実行ファイル/シェルをパッケージから自動実行しない。コンパイルは引数配列、ネット/機密環境変数を不要に継承しない、可能なOS制限。プロセス隔離だけで完全安全とは言えないため信頼済みソースのみ。
描画/物理/制御/探索に別プロファイル。FPS、p95、物理step、実時間倍率、CPU/GPU/メモリ、探索候補数・時間を計測。暫定目標：通常3D 30FPS以上、2D 60FPS目標、停止要求1秒以内、同じ端末の2D描画負荷比較。実機/PCで測定し、未達は報告。
