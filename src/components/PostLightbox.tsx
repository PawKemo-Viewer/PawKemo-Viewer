import { fileUrl, isVideoFile } from "../api"
import { t } from "../i18n"
import type { PawFile } from "../types"

interface PostLightboxProps {
  file: PawFile
  index: number
  total: number
  service: string
  postId: string
  referer?: string
  onNavigate: (index: number) => void
  onClose: () => void
}

/** 投稿詳細の画像 / 動画ビューア。キーボード操作は PostPage が担当する。 */
export function PostLightbox({
  file,
  index,
  total,
  service,
  postId,
  referer,
  onNavigate,
  onClose,
}: PostLightboxProps) {
  const hasPrev = index > 0
  const hasNext = index < total - 1
  const src = fileUrl(file, service, postId, referer)
  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={t("post.imageViewer")}
      onClick={onClose}
    >
      {isVideoFile(file) ? (
        <video src={src} controls autoPlay playsInline onClick={(event) => event.stopPropagation()} />
      ) : (
        <img src={src} alt={file.name} onClick={(event) => event.stopPropagation()} />
      )}
      <div className="lightbox-caption" onClick={(event) => event.stopPropagation()}>
        {total > 1 && (
          <span className="lightbox-pos">
            {index + 1} / {total}
          </span>
        )}
        <button
          className="btn"
          onClick={() => hasPrev && onNavigate(index - 1)}
          disabled={!hasPrev}
          aria-label={t("post.prev")}
        >
          ←
        </button>
        <a href={src} target="_blank" rel="noreferrer" download>
          {file.name}
        </a>
        <button
          className="btn"
          onClick={() => hasNext && onNavigate(index + 1)}
          disabled={!hasNext}
          aria-label={t("post.next")}
        >
          →
        </button>
        <button className="btn" onClick={onClose}>
          {t("common.close")}
        </button>
        <span className="lightbox-hint small">{t("post.lightboxHint")}</span>
      </div>
    </div>
  )
}
