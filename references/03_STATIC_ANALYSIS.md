# 参考アプリの後日取得静的解析（2026-12-23 JST）
対象 https://www.haing2811.dev/wro-3d-simulator
初回報告01ではWebGL失敗・バンドル本文未取得。その後ユーザー提供のHAR、HTML、JS、CSS、スクリーンショットを確認した。以下は静的解析であり、全機能実行テストではない。
## 根拠（同梱しない原本）
index-KGl7MXd0.js SHA256 bc1e547982854e54d4eeccfff3f1b25604783e124b2d4dbc41202de9317b9d6e
pyodideWorker-5rjxeX8O.js SHA256 f3a07f7744edbba756a9b04cb622bf8d87541baec765dffcc192ff5b4e371f38
www.haing2811.dev.har SHA256 cfc165a7724cf1d9a50b1cba53de10e489c913448e5dc959b889cad5c9f33f37
sw.js SHA256 a45c960ff6543940c8227be72a61e011007a254bc9b81aef565e43c20e07fa53
HAR 27 requests、site17/jsDelivr10。robot_config.json、assets/missions/elementary_2026.json、.io、WebP、manifest、worker等を取得。API index本文は解析未完。ソースマップ未発見、GitHub対象repo/アプリ本体license未特定。公開バンドルは公開ソースリポジトリではない。
## 静的に確認した実装
| 対象 | 根拠（mainはminifiedの識別子/位置、workerは行） | 確認事項 |
|---|---|---|
| 描画・物理 | クレジット・JS | Three.js、Rapier。ロボット主ボディ kinematicVelocityBased、createRobotBody() 約char5245111/line3827。setLinvel/setAngvel、壁方向速度を制限、加減速/摩擦補正。腕はkinematicPositionBased、ミッション物体はdynamic＋CCD、壁/マットfixed。真の車輪トルク駆動と同一でない。 |
| 競技設定 | elementary_2026.json | 120Hz、重力-9810mm/s²、mat摩擦.58 wall.35、mass700g、線速度制限550mm/s/角速度260deg/s、16 dynamic missions、179 collider定義。JSフィールド2362×1143mm。 |
| 車輪構成 | robot_config.json | 100% power 35cm/s、spin180deg/s、wheel_diameter_cm6.24、track_width_cm17.6、spin tolerance.6°。モデル輪径62.6mm、軸座標差167.6mm。設定と幾何値が同一ではない。error disabled取得値。 |
| モータ | class EL 約char5336491/line4222、beforePhysicsStep | DC時定数60ms、coast180ms brake30ms、加速上限2000deg/s²、target減速、stall判定、角度epsilon2°。車輪モデル速度からencoder積分、実床移動と独立。左右速度から並進・回転を計算。 |
| 誤差 | transformDriveCommand 約char5335179 | batteryLossPct, mismatch, slip, launch slip, noise, wheel diam/track error、seed付き乱数、gyro drift/noise/bump。 |
| センサ | sampleSensor 約char5331523 line4222 | マットRGB加重サンプル、輝度0.299/0.587/0.114、反射0〜100、姿勢変換。横色検出にオブジェクトID/ラベルのヒューリスティック。実光学ではない。 |
| Python実行 | pyodideWorker 707, 23, 274-378,410-460,466-494,571-677 | Pyodide 0.27.5、カスタムPybricks互換shim、Motor/ColorSensor/IMU/DriveBase。SharedArrayBuffer(64), Atomics wait/notify, JSON RPC、sim_time_msの仮想時間。Stopでworker終了。実Pybricks firmwareではない。 |
| API制限 | 同worker DriveBase/IMU/battery | use_gyroはangle等限定、_moveはwheel target、加速度の設定が直接適用されない、速度state 0、加速度/tilt stub、battery 8000mV/150mA固定。全API実動作は未試験。 |
| モデル | JS/HTML | robot import .ioのみ、zip model2.ldr/model.ldr等。field editor .io,.glb,.gltf,.obj,.stl。衝突近似・volume推定、独自chassis collider、contact+fixed jointのgrip assist。汎用CAD robot直接取込未確認。 |
| 設定・保存 | JS | localStorage wro2026_robot_full_config_v3 / wro2026_ide_files_v1 / field開始姿勢、IndexedDB wro-sim-robots。 |
| 通信・オフライン | HAR, sw.js | COOP same-origin, COEP credentialless。cache wro-sim-v4、navigation/field network-first/cache fallback、hash JS/CDN cache-first refresh。初回完全offlineは未確認。Real hub WebBluetooth Pybricks用、MOTION対応を示さない。 |
| IDE・性能 | codeEditor, pyLanguageWorker, JS | CodeMirror、補完/診断worker。FPS/step/draw calls/triangles/load time計測コード。実測FPS未取得。 |
| 設定と実装の差 | JS検索 | enableMotorTorqueCurve/enableEncoderQuantization/gyroLatencyMs/controlLoopPeriodMsはUI/presetの参照のみ確認、機能実適用未確認。battery sag telemetryとbatteryLossPct別。report距離誤差にheuristic、overheatFactor=1。表示を物理精度の証明にしない。 |
## 動作確認の限界
ユーザー提供PC画面 Elementary 2026、走行Finished 00:57.51、console heading719、front arm -60→-45 clamp。画面上の1例であり、再現性・精度・全API・実時間性能を検証したものではない。クラウドブラウザはWebGLエラー、全機能の操作試験なし。本ZIPに原本JS・HAR・画面・モデルは収録しない。報告01の再テスト計画を参照。
## 権利
クレジット: Three.js MIT、Rapier Apache-2.0、Pyodide MPL-2.0、Pybricks API MIT、CodeMirror MIT、meshoptimizer MIT、fflate MIT、LDraw CC BY 2.0/4.0、LDCad shadow CC BY-SA4、Kinebrick MIT（着想）。mission JSONはQuirkyCort/gears GPL-3.0のクレジット。これらからアプリ自身の許諾を推定しない。公式ライブラリを別取得して独自実装。原本の公開JSを転載・改変配布しない。
