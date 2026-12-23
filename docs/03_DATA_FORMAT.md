# ファイル契約 v1（新規仕様）
拡張子 .wrobot/.wfield/.wcal/.wrun/.wproject はZIP（UTF-8、manifest.json必須）。schemas/*.schema.jsonはmanifestのJSON Schema 2020-12。互換性を壊す変更はschemaVersionを上げ、旧版は明示移行。JSONはNaN/Infinity禁止、IDは不変、種別一致。側ファイルはZIP内部の相対パス、任意ハッシュをassetsに記録し検証。パッケージ名ではなくkindで識別。プロジェクトは他パッケージをassetsに含めて可搬化する（実行ソースは別途ユーザーが選択、実行信頼確認）。同じIDの別revisionは上書きせず別版。
## 座標・単位
すべてmm・kg・s・rad（電圧V、PWM正規化 -1..1、ADC生値は専用欄）。姿勢 pose=[x,y,z,roll,pitch,yaw]、右手系、床 Z=0、車体原点は左右駆動軸の中点を床へ射影。+X前方、+Y左、+Z上、+yaw反時計回り。フィールド原点はマット左下（上面図で+X右,+Y上）。画像原点は左上、Y反転。GLBのm/Y-up、STL単位なし、STEP単位付きを正規化。画面座標を保存しない。MOTION firmware角度はdeg時計回り正（過去レビューと現行の記述に基づく、APIごとに再確認）、境界で変換し二重反転をテストする。
## 内容
- robot: 表示はGLBまたはprimitive、衝突形状はbox/cylinder/hull、各部品pose、質量・摩擦・関節、左右輪、4センサ、IMU、サーボ。CADにない部品は原始形状で補完。geometry/physicsの不明値はパラメータのstatus unknown/value null。描画と衝突を混同しない。
- field: 寸法、壁、物体、マット反射、開始姿勢、shuffle seed/制約、任意score rules。公式データの権利と出典を保持。サンプルは非公式合成デモ。物体id・初期poseは固定。
- calibration: 対応robot revision、sourceSha256（正確な全ソース/設定のビルド入力ハッシュ）、surface、condition、動画ID+測定条件、fit/holdout、係数と不確かさ、評価前後。適合不一致は拒否/明示。パラメータ変更はシミュレーションへだけ、firmwareを書換えない。
- run: 入力パッケージID+revision、sourceSha256、seed、実行状態、時間・誤差・衝突、任意trajectory.csv、実機動画由来とシムを区別。再生機能は作らない。出力は解析・検証目的。
- project: robot/field/calibrationへの相対参照、実行ソースの選択、route targets（順序、姿勢、任意mode）、seed、表示モード。生成コードの保存先は別ディレクトリ、外部ソースは再選択可能。
## 状態と妥当性
parameter status measured / specified / estimated / synthetic / unknown。unknownのみnull、その他は根拠必須。estimatedは信頼区間や注意を保持。schemasは構造検証、アプリは参照存在、寸法正/整合、ID重複、衝突形状・関節参照、左右輪、4センサー、bounds、API対応、hash一致、ZIP path traversal/シンボリックリンク/展開サイズ・個数制限、未知バージョン拒否を追加する。暫定上限: 500MB展開、2000 entries、単一200MB、圧縮比200（画像等で超過は明示レビュー）。ユーザーの元ファイルは非破壊。
CSV trajectory: t_s,x_mm,y_mm,yaw_rad,left_mm_s,right_mm_s,quality。時刻昇順、欠測は空欄、quality=observed/estimated/missing/synthetic。動画から未観測の左右速度は空欄。ファイルはUTF-8、列名固定。
