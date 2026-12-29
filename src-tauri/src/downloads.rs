//! 一括画像ダウンロードの保存先と取得を扱う。
//!
//! 保存先は Logs / Languages と同じ Documents を基準にする。
//! モバイルは `Documents/Downloads`、デスクトップは `Downloads/PawKemoView`。
//! Android 10 以降は端末の共有 `Download/PawKemoViewer` へ MediaStore 経由で保存する。
//! 作成できない場合は Documents、最後にアプリデータ領域へフォールバックする。
//!
//! 実装は責務ごとに `downloads/` 以下へ分割している:
//! - `storage`: 保存先、ファイル名、衝突回避、原子的な書き込み
//! - `fetch`: HTTP 取得、Referer / Origin / Cookie の判定
//! - `page`: 外部ページ HTML からの画像 URL 抽出
//! - `runner`: 実行ロック、連番保存、進捗イベント、コマンド

mod fetch;
mod page;
pub(crate) mod runner;
pub(crate) mod storage;
