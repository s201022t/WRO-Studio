# 利用するライブラリと配布範囲

requirements.txt の固定版についてインストール済み配布物のメタデータを確認した。外部ライブラリの実体は配布用 ZIP に含めず、初回セットアップで各配布物から導入する。

|対象|ライセンス表示・注意点|
|---|---|
|absl-py、etils、mujoco|Apache-2.0|
|attrs、glcontext、glfw、jsonschema、jsonschema-specifications、moderngl、referencing、rpds-py、trimesh、zipp|MIT|
|fsspec、PyOpenGL|BSD-3-Clause|
|numpy|BSD系。追加の同梱ライブラリの表示は配布物を参照|
|pillow|MIT-CMU|
|typing_extensions|PSF-2.0|
|pypdfium2|Apache-2.0 または BSD-3-Clause、PDFium 等の個別条件あり|
|cadquery-ocp-novtk|利用中の wheel のメタデータではライセンス未確定。OCP と Open CASCADE 本体の条件を再配布前に要確認|

配布用 sample.exe は同梱の sample.cpp を MSVC /MD でビルドします。必要な x64 VC ランタイムは別途必要です。コンパイラやランタイムの DLL は同梱しません。

Python、Tcl/Tk、Node.js、Visual Studio C++ ツール、Windows SDK は個別導入。既存 V7、実機側の制御コード、参考JSONと派生モデル、公式競技画像、CAD、ネットワーク記録も同梱しない。ローカルでの動作確認は再配布の許諾確認を意味しない。公開前にプロジェクト自体の配布許諾も確認する。
