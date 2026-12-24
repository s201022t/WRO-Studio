# 統合改修の判断

開始時 main、origin/main とも dcfcc5d。WRO_STUDIO_REWORK.md と利用者の最新指示を優先する。既存Tk・ModernGLと物理プロセス境界を維持し、実測で判明した描画範囲の無駄と操作上の不足を個別修正する。外部VS Code起動と本リポジトリへの通常pushは最新指示に従う。
異常番号はd43dae1の列挙順に基づく。未知の22を正常化せず停止する。直近512周期の入出力と実行条件はGit除外の.build/diagnosticsでのみ扱う。試験は信頼済み制御ヘッダーを照合した後、生成したソースごとに実行する。
0928160から固定ドットを任意のproject v1拡張として保存。V7の左下原点を維持。./python.cmd -m unittest test_route test_ui と test_dots は計16件成功。./python.cmd course_ui_probe.py は固定点に吸着後2点走行、Senior 8.677秒、Junior 5.022秒で5 mm以内、合成フォーク10.090秒で解放。次は汎用搬送探索と機体表示。
