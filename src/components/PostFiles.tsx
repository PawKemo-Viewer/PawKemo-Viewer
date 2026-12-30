import { fileUrl, thumbUrl, isVideoFile } from "../api"
import { t } from "../i18n"
import { logError, logWarn } from "../log"
import type { PawFile } from "../types"

interface PostFileGalleryProps {
  files: PawFile[]
  service: string
  creatorId: string
  postId: string
  proxyReferer?: string
  loadOriginalImages: boolean
  excludeFanboxCover: boolean
  onToggleOriginal: () => void
  onToggleExcludeCover: (value: boolean) => void
  onOpenLightbox: (index: number) => void
}

/** 投稿詳細の画像 / 動画ギャラリー（サムネイル表示と元画像切替）。 */
export function PostFileGallery({
  files,
  service,
  creatorId,
  postId,
  proxyReferer,
  loadOriginalImages,
  excludeFanboxCover,
  onToggleOriginal,
  onToggleExcludeCover,
  onOpenLightbox,
}: PostFileGalleryProps) {
  return (
    <div className="post-files">
      <div className="section-row">
        <span className="small">
          {t("post.filesCount", { n: files.length })} ·{" "}
          {t(loadOriginalImages ? "post.originalImage" : "post.thumbnail")}
        </span>
        {service === "fanbox" && (
          <label className="small">
            <input
              type="checkbox"
              checked={excludeFanboxCover}
              onChange={(e) => onToggleExcludeCover(e.target.checked)}
            />
            {t("post.excludeCover")}
          </label>
        )}
        <button className="btn btn-sm" onClick={onToggleOriginal}>
          {t(loadOriginalImages ? "post.backToThumbnail" : "post.loadOriginals")}
        </button>
      </div>
      {files.length === 0 && <p className="small">{t("post.noFiles")}</p>}
      {files.map((f, i) => (
        <figure key={i} className="post-file">
          {isVideoFile(f) ? (
            <video
              src={fileUrl(f, service, postId, proxyReferer)}
              controls
              preload="metadata"
              playsInline
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <img
              loading="lazy"
              src={loadOriginalImages ? fileUrl(f, service, postId, proxyReferer) : thumbUrl(f)}
              alt={f.name}
              onClick={() => onOpenLightbox(i)}
              onError={(e) => {
                const el = e.currentTarget
                const full = fileUrl(f, service, postId, proxyReferer)
                const src = el.getAttribute("src") || ""
                if (src !== full) {
                  logWarn(
                    `投稿画像サムネイル取得失敗 service=${service} creatorId=${creatorId} postId=${postId} file=${f.path}; full URL で再試行`,
                  )
                  el.setAttribute("src", full)
                } else {
                  logError(
                    `投稿画像取得失敗 service=${service} creatorId=${creatorId} postId=${postId} file=${f.path}`,
                  )
                  el.style.display = "none"
                }
              }}
            />
          )}
          <figcaption>
            <a href={fileUrl(f, service, postId, proxyReferer)} target="_blank" rel="noreferrer" download>
              {f.name}
            </a>
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

interface PostFileListProps {
  files: PawFile[]
  service: string
  postId: string
  proxyReferer?: string
  loadOriginalImages: boolean
  excludeFanboxCover: boolean
  loadedFiles: Set<number>
  onLoadAll: () => void
  onLoadFile: (index: number) => void
  onToggleOriginal: () => void
  onToggleExcludeCover: (value: boolean) => void
}

/** 投稿詳細のファイル一覧表示（名前・種別と個別読み込み）。 */
export function PostFileList({
  files,
  service,
  postId,
  proxyReferer,
  loadOriginalImages,
  excludeFanboxCover,
  loadedFiles,
  onLoadAll,
  onLoadFile,
  onToggleOriginal,
  onToggleExcludeCover,
}: PostFileListProps) {
  return (
    <div className="post-file-list-wrap">
      <div className="section-row">
        <span className="small">{t("post.listModeFiles", { n: files.length })}</span>
        <div className="creator-actions">
          {service === "fanbox" && (
            <label className="small">
              <input
                type="checkbox"
                checked={excludeFanboxCover}
                onChange={(e) => onToggleExcludeCover(e.target.checked)}
              />
              {t("post.excludeCover")}
            </label>
          )}
          <button className="btn btn-sm" onClick={onLoadAll}>
            {t("post.loadAll")}
          </button>
          <button className="btn btn-sm" onClick={onToggleOriginal}>
            {t(loadOriginalImages ? "post.backToThumbnail" : "post.loadOriginals")}
          </button>
        </div>
      </div>
      <ul className="post-file-list">
        {files.map((f, i) => (
          <li key={i} className="post-file-row">
            <div className="post-file-head">
              <span className="post-file-name">{f.name || t("post.unnamed")}</span>
              <span className="small">{t(isVideoFile(f) ? "post.video" : "post.image")}</span>
              {loadedFiles.has(i) ? (
                <a href={fileUrl(f, service, postId, proxyReferer)} target="_blank" rel="noreferrer" download>
                  {t("post.save")}
                </a>
              ) : (
                <button className="btn btn-sm" onClick={() => onLoadFile(i)}>
                  {t("post.load")}
                </button>
              )}
            </div>
            {loadedFiles.has(i) &&
              (isVideoFile(f) ? (
                <video
                  src={fileUrl(f, service, postId, proxyReferer)}
                  controls
                  preload="metadata"
                  playsInline
                />
              ) : (
                <img
                  loading="lazy"
                  decoding="async"
                  src={loadOriginalImages ? fileUrl(f, service, postId, proxyReferer) : thumbUrl(f)}
                  alt={f.name}
                />
              ))}
          </li>
        ))}
      </ul>
    </div>
  )
}
