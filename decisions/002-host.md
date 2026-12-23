# 002 PC試験
ユーザー許可は WRO2027 d43dae162d812ca2375943b61931ec5d2f73a606 の Robot/include に限定。probe.py で一致する入力だけ試験。実機は Passive、enable=false、換算値・出力上限ゼロで準備不可。PCでは合成モデル専用の係数を別に使用し上限0.30、サーボ電源禁止を保持。合成機体の最高速度400mm/sと不感帯0.08から上限時約95.65mm/s。tank(600,80)の要求960mm/sには追従不能。異常5を保持する。
Programは最大32件、tank(mm,percent)、spin(時計回りdeg,percent)は速度percent×12。Executor.tickを1msで呼び、実機のboard.hや割込み、電源、通信、推定器は再現しない。エンコーダ速度は20ms窓、IMUは理想、ADCは点サンプル0〜adc_max。プロセス回収にWindows Jobを使用。隔離環境ではなく信頼したコード限定。
V7 competition/engine.mjs は +Y 前方、時計回り正。t=π/2-yaw とし、外形を車体・車輪・固定姿勢アームの包絡矩形にする。停止のみ、安全余裕5mm、速度5%は合成試験値。V7の所要時間は物理実測と区別。Node 24.22.3 (MIT等) / Python付属Tk 8.6 (Tcl/Tk license) は環境依存で再配布なし。
補正はprogram.h単体ではなくホスト入力全体のdigestへ照合。合成サンプルのハッシュは同梱cppのみで照合失敗するため、実行時の適合を偽らない。接触は現状平面包絡矩形での準静的押出、衝突数は非接触から接触への遷移回数。
