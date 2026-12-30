import type { MouseEvent } from "react"
import { formatDate } from "../format-date"
import { t } from "../i18n"
import { looksLikeHtml, sanitizePostContent } from "../post-content"
import type { PawComment } from "../types"
import { Empty, ErrorBox, Spinner } from "./Feedback"

interface PostCommentsProps {
  comments: PawComment[] | null
  error: unknown
  service: string
  postId: string
  proxyReferer?: string
  onOpenExternalLink: (event: MouseEvent<HTMLDivElement>) => void
}

/** 投稿詳細のコメント一覧。取得状態と HTML コメントのサニタイズを担当する。 */
export function PostComments({
  comments,
  error,
  service,
  postId,
  proxyReferer,
  onOpenExternalLink,
}: PostCommentsProps) {
  return (
    <div className="section">
      <h3>{t("post.comments")}</h3>
      {error !== null && error !== undefined && <ErrorBox error={error} />}
      {error === null && comments === null && <Spinner label={t("post.commentsLoading")} />}
      {error === null && comments && comments.length === 0 && <Empty text={t("post.noComments")} />}
      {comments && comments.length > 0 && (
        <ul className="comment-list">
          {comments.map((comment) => (
            <li key={comment.id} className="comment">
              <div className="comment-head">
                <b>{comment.commenter_name || comment.commenter}</b> · {formatDate(comment.published)}
              </div>
              <div
                className="comment-body"
                onClick={onOpenExternalLink}
                {...(looksLikeHtml(comment.content)
                  ? {
                      dangerouslySetInnerHTML: {
                        __html: sanitizePostContent(comment.content, service, postId, proxyReferer),
                      },
                    }
                  : { children: comment.content })}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
