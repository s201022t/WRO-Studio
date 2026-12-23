# MOTION C++実行契約
## 確認済み（資料の時点）
現行mainから Robot/platformio.ini、Robot/include/program.h、README.mdを取得。board=cytron_motion_2350_pro、Arduino earlephilhower、固定platform commit b106a2793bfc7d17ad6914f17bc8c8e2ddafb723。program.hは MyProgram : ml::Program のrunMyProgram()に tank(600,80),spin(90,70),line(400,80),tlineL(1,60),pivot(-90,60,ml::R),tank(-300,70)。turn(deg) と1引数tankは確認されていない。過去レビュー05にはAction登録式、capacity=32、暗黙結合、速度引数必須、終点補正継続が記録。現在の実装全文は未取得、変更の可能性あり。
## 実装
同じ制御コア＋ホストHALを実行すること。元のprogram.hや制御コードは外部VS Codeで編集し、毎回現在の保存版をbuild; 入力依存関係のhashでキャッシュ。C++17等は実コードに合わせる。PC用ターゲットは純粋C++でプラットフォーム依存境界を置換し、GPIO/PWM→モータ、PIO encoder→カウント、I2C IMU→サンプル、ADC/DMA→ライン4ch、PWM servo→関節、ボタン/時計→仮想化。センサ異常・停止/エラーも返す。Arduino/RP2350 SDKの全機能エミュレーションは対象外。ハード割り込み・デュアルコアのレース等は未再現と記録、テスト対象スケジューリングを明示。実コードと変更点、ビルドフラグ、依存、実機互換API一覧を保存。
既定Passive/enable=false/powerVerified=falseを実機で変更しない。シム専用targetはvirtual enable/virtual powerで安全分離し、ファーム設定は非破壊。PCからボードへuploadしない。
## IPC設計案
length-prefixed JSONまたはローカルpipe binary。HELLO {protocolVersion, sourceHash, supportedApi}→INIT {runId, virtualClock, config}→TICK {seq,t_ns,encoderTicks[2],gyro,adc[4],button}→OUTPUT {seq,pwm[2],servoTargets,flags,stdout}。DONE {reason,metrics}、CANCEL、ERROR。各tick順序・runId検査、重複/欠落/遅延タイムアウト。実行ループはC++のソースから動作、ホスト側は指令・センサのみ。Action queueが事前登録される場合はその意味を維持。時計や乱数は仮想、無限ループはプロセス監視で停止。ユーザーが信頼したソース以外はビルド/実行不可。標準出力と診断は折りたたみ。
## API生成
API profileを実ヘッダ・コンパイル試験で確定。暫定現行は距離mm、角度deg時計回り正、速度percent、spin。計画上はtank(mm),turn(deg)（距離/角度から自動速度、左右同期、走行中補正、一度の停止）だが現行APIに勝手に追加しない。新APIをWRO2027側で実装する場合は別変更としてレビュー/承認。実装済みprofileだけ生成可能、未対応curve/shift/arc/lineは候補から除外。動作の余計な結合、停止後の再始動、中心ずれ、後進符号、容量超過を検証。生成は専用ディレクトリへ、MyProgram外枠など実APIに適合。元program.hを上書きせず、host runnerの選択したエントリとして実行する。
