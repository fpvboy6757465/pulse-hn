import { formatNumber, timeAgo } from '../domain/format'
import type { Story } from '../domain/types'
import {
  ArrowUpIcon,
  BookmarkIcon,
  CommentIcon,
  ExternalIcon,
  FlameIcon,
} from './icons'

interface StoryCardProps {
  story: Story
  rank: number
  bookmarked: boolean
  onToggleBookmark: (story: Story) => void
  now: number
}

export function StoryCard({ story, rank, bookmarked, onToggleBookmark, now }: StoryCardProps) {
  const titleId = `story-title-${story.id}`
  const bookmarkLabel = bookmarked
    ? `Убрать из закладок: ${story.title}`
    : `Добавить в закладки: ${story.title}`

  return (
    <article className="story" aria-labelledby={titleId} data-testid={`story-${story.id}`}>
      <div className="story__rank" aria-hidden="true">
        {String(rank).padStart(2, '0')}
      </div>

      <div className="story__body">
        <div className="story__top">
          {story.domain ? (
            <span className="story__domain">
              <span className="story__dot" aria-hidden="true" />
              {story.domain}
            </span>
          ) : (
            <span className="story__domain story__domain--ask">
              <FlameIcon width={14} height={14} />
              обсуждение на HN
            </span>
          )}
          <span className="story__age">{timeAgo(story.time, now)}</span>
        </div>

        <h3 className="story__title" id={titleId}>
          <a
            href={story.url ?? story.hnUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="story__link"
          >
            {story.title}
            <ExternalIcon className="story__ext" width={15} height={15} />
          </a>
        </h3>

        <div className="story__meta">
          <span className="story__score" title="Рейтинг">
            <ArrowUpIcon width={14} height={14} />
            {formatNumber(story.score)}
          </span>
          <span className="story__author">by {story.by}</span>
          <a
            className="story__comments"
            href={story.hnUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Комментарии к «${story.title}»: ${story.comments}`}
          >
            <CommentIcon width={14} height={14} />
            {formatNumber(story.comments)}
          </a>
        </div>
      </div>

      <button
        type="button"
        className={`bookmark-toggle${bookmarked ? ' is-active' : ''}`}
        aria-pressed={bookmarked}
        aria-label={bookmarkLabel}
        title={bookmarked ? 'Убрать из закладок' : 'Сохранить в закладки'}
        onClick={() => onToggleBookmark(story)}
      >
        <BookmarkIcon filled={bookmarked} width={18} height={18} />
        <span>{bookmarked ? 'В закладках' : 'В закладки'}</span>
      </button>
    </article>
  )
}
