import { useCallback, useEffect, useMemo, useState } from 'react'
import { timeAgo } from './domain/format'
import { FEEDS, type FeedType, type Story } from './domain/types'
import { getBrowserStorage } from './data/cache'
import { loadBookmarks, removeBookmark, saveBookmarks, toggleBookmark } from './data/bookmarks'
import { PAGE_SIZE } from './data/feedService'
import { useFeed } from './state/useFeed'
import { useOnline } from './state/useOnline'
import { StoryCard } from './ui/StoryCard'
import {
  AlertIcon,
  BookmarkIcon,
  PulseMark,
  RefreshIcon,
  WifiOffIcon,
} from './ui/icons'

type View = FeedType | 'bookmarks'

const VIEW_LABELS: Record<View, string> = {
  top: 'Топ',
  new: 'Новые',
  best: 'Лучшие',
  bookmarks: 'Закладки',
}

function useNow(): [number, () => void] {
  const [now, setNow] = useState(() => Date.now())
  const touch = useCallback(() => setNow(Date.now()), [])
  useEffect(() => {
    const timer = window.setInterval(touch, 60_000)
    return () => window.clearInterval(timer)
  }, [touch])
  return [now, touch]
}

interface FeedViewProps {
  feed: FeedType
  now: number
  onDataSettled: () => void
  bookmarkIds: Set<number>
  onToggleBookmark: (story: Story) => void
}

function FeedView({ feed, now, onDataSettled, bookmarkIds, onToggleBookmark }: FeedViewProps) {
  const controller = useFeed(feed)
  const {
    ids,
    targetIds,
    stories,
    page,
    status,
    loadingMore,
    error,
    notice,
    updatedAt,
    hasMore,
    loadMore,
    reload,
  } = controller

  const { status: settleStatus, updatedAt: settleUpdatedAt } = controller
  useEffect(() => {
    if (settleStatus === 'ready') onDataSettled()
  }, [settleStatus, settleUpdatedAt, onDataSettled])

  const visibleStories = targetIds
    .map((id) => stories[id])
    .filter((story): story is Story => Boolean(story))
  const hint = FEEDS.find((item) => item.id === feed)?.hint ?? ''
  const busy = status === 'loading' || status === 'refreshing'
  const showError = status === 'error' && visibleStories.length === 0

  if (status === 'loading' && visibleStories.length === 0) {
    return (
      <section className="panel panel--state" aria-busy="true" aria-label="Загрузка ленты">
        <div className="skeleton-row" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
        <p className="state-note">Слушаем сигнал Hacker News…</p>
      </section>
    )
  }

  if (showError) {
    return (
      <section className="panel panel--state" role="alert">
        <span className="state-icon state-icon--error">
          <AlertIcon width={22} height={22} />
        </span>
        <h2>Лента не отвечает</h2>
        <p>{error ?? 'Не удалось загрузить истории Hacker News.'}</p>
        {ids.length > 0 && (
          <p className="state-note">В кэше есть {ids.length} id — попробуйте обновить ещё раз.</p>
        )}
        <button type="button" className="button button--accent" onClick={reload}>
          Попробовать снова
        </button>
      </section>
    )
  }

  return (
    <section className="feed" aria-label={`Лента: ${VIEW_LABELS[feed]}`}>
      <div className="feed__toolbar">
        <div className="feed__summary">
          <span className="feed__hint">{hint}</span>
          <span className="feed__count">
            показано {visibleStories.length} из {ids.length}
          </span>
        </div>
        <div className="feed__tools">
          {updatedAt && (
            <span className="feed__updated" data-testid="updated-at">
              обновлено {timeAgo(Math.floor(updatedAt / 1000), now)}
            </span>
          )}
          <button
            type="button"
            className={`button button--ghost${busy ? ' is-busy' : ''}`}
            onClick={reload}
            disabled={busy}
            aria-label="Обновить ленту"
          >
            <RefreshIcon width={16} height={16} />
            {status === 'refreshing' ? 'Обновляем…' : 'Обновить'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="banner" role="status">
          <WifiOffIcon width={17} height={17} />
          <span>{notice}</span>
        </div>
      )}

      {visibleStories.length === 0 ? (
        <div className="panel panel--state">
          <span className="state-icon">
            <PulseMark width={34} height={34} />
          </span>
          <h2>В ленте пока пусто</h2>
          <p>Hacker News не вернул ни одной истории для этого раздела.</p>
          <button type="button" className="button button--accent" onClick={reload}>
            Обновить
          </button>
        </div>
      ) : (
        <div className="stories">
          {targetIds.map((id, index) => {
            const story = stories[id]
            if (!story) return null
            return (
              <StoryCard
                key={story.id}
                story={story}
                rank={index + 1}
                bookmarked={bookmarkIds.has(story.id)}
                onToggleBookmark={onToggleBookmark}
                now={now}
              />
            )
          })}
        </div>
      )}

      {visibleStories.length > 0 && (
        <div className="pagination">
          {hasMore ? (
            <>
              <button
                type="button"
                className="button button--load"
                onClick={() => void loadMore()}
                disabled={loadingMore || status !== 'ready'}
              >
                {loadingMore ? 'Загружаем…' : `Загрузить ещё ${Math.min(PAGE_SIZE, ids.length - page * PAGE_SIZE)}`}
              </button>
              <p className="pagination__note">
                Страница {page} · всего в ленте {ids.length} историй
              </p>
            </>
          ) : (
            <p className="pagination__end">
              <span aria-hidden="true">∎</span> Вы дошли до конца ленты — {ids.length} историй
            </p>
          )}
        </div>
      )}
    </section>
  )
}

interface BookmarksViewProps {
  bookmarks: Story[]
  now: number
  onToggleBookmark: (story: Story) => void
  onOpenFeed: () => void
}

function BookmarksView({ bookmarks, now, onToggleBookmark, onOpenFeed }: BookmarksViewProps) {
  if (bookmarks.length === 0) {
    return (
      <section className="panel panel--state">
        <span className="state-icon">
          <BookmarkIcon width={26} height={26} />
        </span>
        <h2>Закладок пока нет</h2>
        <p>
          Нажмите «В закладки» на любой истории — она сохранится в этом браузере и будет
          доступна даже без сети.
        </p>
        <button type="button" className="button button--accent" onClick={onOpenFeed}>
          Открыть ленту
        </button>
      </section>
    )
  }

  return (
    <section className="feed" aria-label="Закладки">
      <div className="feed__toolbar">
        <div className="feed__summary">
          <span className="feed__hint">сохранённые истории</span>
          <span className="feed__count">{bookmarks.length} шт.</span>
        </div>
        <span className="feed__updated">хранятся локально в браузере</span>
      </div>
      <div className="stories">
        {bookmarks.map((story, index) => (
          <StoryCard
            key={story.id}
            story={story}
            rank={index + 1}
            bookmarked
            onToggleBookmark={onToggleBookmark}
            now={now}
          />
        ))}
      </div>
    </section>
  )
}

export default function App() {
  const online = useOnline()
  const [now, touchNow] = useNow()
  const [view, setView] = useState<View>('top')
  const [bookmarks, setBookmarks] = useState<Story[]>(() => loadBookmarks(getBrowserStorage()))
  const bookmarkIds = useMemo(() => new Set(bookmarks.map((story) => story.id)), [bookmarks])

  const handleToggleBookmark = useCallback((story: Story) => {
    setBookmarks((previous) => {
      const next = previous.some((item) => item.id === story.id)
        ? removeBookmark(previous, story.id)
        : toggleBookmark(previous, story)
      saveBookmarks(next, getBrowserStorage())
      return next
    })
  }, [])

  const handleDataSettled = useCallback(() => touchNow(), [touchNow])

  return (
    <div className="app">
      <div className="ambient" aria-hidden="true" />

      <header className="topbar">
        <a
          className="brand"
          href="./"
          onClick={(event) => {
            event.preventDefault()
            setView('top')
          }}
          aria-label="Pulse — на главную ленту"
        >
          <PulseMark className="brand__mark" />
          <span className="brand__text">
            <strong>Pulse</strong>
            <small>Hacker News reader</small>
          </span>
        </a>

        <div className="topbar__right">
          <span
            className={`connection${online ? ' is-online' : ' is-offline'}`}
            data-testid="connection"
          >
            {online ? (
              <>
                <span className="connection__dot" aria-hidden="true" />
                онлайн
              </>
            ) : (
              <>
                <WifiOffIcon width={14} height={14} />
                офлайн
              </>
            )}
          </span>
        </div>
      </header>

      {!online && (
        <div className="banner banner--top" role="status">
          <WifiOffIcon width={17} height={17} />
          <span>Сети нет — Pulse показывает кэш и сохранённые закладки.</span>
        </div>
      )}

      <nav className="views" aria-label="Разделы">
        {(['top', 'new', 'best', 'bookmarks'] as View[]).map((item) => (
          <button
            key={item}
            type="button"
            className={`views__item${view === item ? ' is-active' : ''}`}
            aria-current={view === item ? 'page' : undefined}
            onClick={() => setView(item)}
          >
            {item === 'bookmarks' && <BookmarkIcon width={15} height={15} />}
            {VIEW_LABELS[item]}
            {item === 'bookmarks' && bookmarks.length > 0 && (
              <span className="views__badge">{bookmarks.length}</span>
            )}
          </button>
        ))}
      </nav>

      <main className="main">
        {view === 'bookmarks' ? (
          <BookmarksView
            bookmarks={bookmarks}
            now={now}
            onToggleBookmark={handleToggleBookmark}
            onOpenFeed={() => setView('top')}
          />
        ) : (
          <FeedView
            key={view}
            feed={view}
            now={now}
            onDataSettled={handleDataSettled}
            bookmarkIds={bookmarkIds}
            onToggleBookmark={handleToggleBookmark}
          />
        )}
      </main>

      <footer className="footer">
        <span>Pulse · портфолио-проект</span>
        <span>
          данные — официальный Hacker News API · кэш 5 минут · закладки в localStorage
        </span>
      </footer>
    </div>
  )
}
