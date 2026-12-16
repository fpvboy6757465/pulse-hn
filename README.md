# Pulse

![CI](https://github.com/fpvboy6757465/pulse-hn/actions/workflows/ci.yml/badge.svg)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0b1020)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline--ready-0b0f14)
![License](https://img.shields.io/badge/license-MIT-green)

**Pulse** — быстрый клиент официального публичного API Hacker News: ленты top / new / best,
пагинация по 8 историй, TTL-кэш с откатом на устаревшие данные, закладки и офлайн-режим.
Без бэкенда и API-ключей: React 19 + TypeScript + Vite, установка как PWA.

![Лента Pulse](docs/screenshots/feed.png)

## Зачем это бизнесу

- **Клиент публичного API без серверной прослойки.** Приложение ходит напрямую в
  `hacker-news.firebaseio.com`, поэтому у него нулевая стоимость инфраструктуры и нет
  единой точки отказа, кроме самого API.
- **Экономия запросов и трафика.** Список id ленты живёт в кэше 5 минут, история — 30 минут;
  повторный заход и переключение разделов не дёргают API заново, а догрузка страницы
  запрашивает только новые элементы (до 4 параллельно).
- **Устойчивость к сбоям.** Если сеть пропала, показываются последние сохранённые данные
  с честным предупреждением; удалённые, «мёртвые» и не-истории отфильтровываются, а не
  ломают список.
- **Понятная архитектура для переиспользования.** Чистый домен, тонкий слой API с
  валидацией `unknown → Story`, сервис кэша с внедряемыми `storage`/`fetch`/`now` —
  всё тестируется без браузера и сети. Замена HN на любой paginated API сводится к
  новому `data/*`-адаптеру.
- **Метрики под контролем.** 71 unit/компонентный тест и 4 E2E-сценария в реальном
  Chromium, включая офлайн-перезагрузку и мок API на уровне сети.

## Возможности

- три ленты Hacker News: «Топ», «Новые», «Лучшие»;
- пагинация: первая страница из 8 историй, кнопка «Загрузить ещё 8»,
  счётчик «показано N из M», номер страницы и конец ленты;
- карточка истории: ранг, домен источника, заголовок со ссылкой, рейтинг, автор,
  относительное время («2 часа назад»), комментарии, Ask HN без внешнего URL;
- закладки: добавление/удаление, отдельная вкладка со счётчиком, сохранение в
  `localStorage` между перезагрузками и полная работа без сети;
- кэш: id лент 5 минут, элементы 30 минут; свежий кэш открывается без единого запроса,
  устаревший используется как запасной вариант при ошибке сети;
- ручное обновление ленты, индикатор «онлайн/офлайн», баннеры о проблемах сети и
  частично недоступных историях, кнопка повтора при полной ошибке;
- PWA: манифест, service worker кэширует оболочку и ассеты (API-запросы не
  перехватываются — за данные отвечает TTL-кэш);
- адаптивная вёрстка для десктопа и мобильных, скелетоны загрузки, доступные
  кнопки и `aria-*`-атрибуты, поддержка `prefers-reduced-motion`.

| Закладки | Мобильная версия |
|---|---|
| ![Закладки](docs/screenshots/bookmarks.png) | <img src="docs/screenshots/mobile.png" width="290" alt="Мобильная лента Pulse" /> |

## Архитектура

```mermaid
flowchart TB
    subgraph UI["React 19 · UI"]
        App["App.tsx<br/>разделы · закладки · онлайн"]
        Cards["StoryCard · icons"]
        Hooks["useFeed · useOnline"]
    end
    subgraph Domain["domain/ · чистые функции"]
        Types["types.ts · FEEDS"]
        Format["format.ts<br/>timeAgo · pluralize · storyDomain"]
    end
    subgraph Data["data/"]
        Api["hnApi.ts<br/>fetchFeedIds · fetchStory · normalizeStory"]
        Service["feedService.ts<br/>loadFeedIds · resolveItems (limit 4)"]
        Cache["cache.ts<br/>TTL · чтение/запись"]
        Marks["bookmarks.ts<br/>валидация · toggle"]
    end
    LS[("localStorage<br/>pulse.cache.v1:* · pulse.bookmarks.v1")]
    HN["Hacker News API<br/>hacker-news.firebaseio.com/v0"]
    SW["public/sw.js<br/>Cache API: оболочка и ассеты"]

    UI --> Hooks --> Service
    Hooks --> Marks
    App --> Cards
    Service --> Api --> HN
    Service --> Cache --> LS
    Marks --> LS
    UI --> Domain
    Service --> Domain
    SW -. офлайн-загрузка оболочки .-> UI
```

- **`src/domain/`** — типы `FeedType`/`Story`, русская плюрализация, относительное время,
  извлечение домена. Без React, сети и браузера.
- **`src/data/hnApi.ts`** — единственное место, знающее URL API. Приводит произвольный
  JSON к `Story | null`, превращает сетевые ошибки и ошибки HTTP/JSON в `HnApiError`,
  корректно пробрасывает `AbortError`.
- **`src/data/feedService.ts`** — `loadFeedIds` (свежий кэш → сеть → устаревший кэш →
  ошибка) и `resolveItems` (свежие элементы из кэша, отсутствующие/устаревшие — из сети
  с пулом до 4 воркеров, порядок id сохраняется, удалённые попадают в `skippedIds`,
  недоступные — в `failedIds`).
- **`src/data/cache.ts`** — обёртка над `localStorage` с TTL и безопасной деградацией
  (битый JSON, переполнение квоты, недоступное хранилище не роняют приложение).
- **`src/data/bookmarks.ts`** — закладки как `Story[]` с валидацией каждого элемента,
  дедупликацией и толерантностью к повреждённым данным.
- **`src/state/useFeed.ts`** — оркестрация загрузки ленты, пагинации, обновления,
  уведомлений и отмены запросов при размонтировании.
- **`public/sw.js`** — cache-first для ассетов, network-first для навигации с фолбэком
  на `index.html`; запросы к HN API не перехватывает. `ignoreVary` обязателен, потому
  что Vite preview отдаёт `Vary: Origin`, а запросы модулей и фоновый `fetch` отличаются
  заголовком `Origin`.

### Модель данных

```ts
interface Story {
  id: number
  title: string
  url: string | null        // null у Ask HN и текстовых постов
  domain: string | null
  by: string
  score: number
  time: number              // unix-секунды
  comments: number
  hnUrl: string             // ссылка на обсуждение
}
```

Ключи `localStorage`:

| Ключ | Значение | TTL |
|---|---|---|
| `pulse.cache.v1:feed:top` / `:new` / `:best` | `{ value: number[], updatedAt }` | 5 минут |
| `pulse.cache.v1:story:<id>` | `{ value: Story, updatedAt }` | 30 минут |
| `pulse.bookmarks.v1` | `Story[]` | бессрочно |

### Пагинация и кэш

- Первая страница — первые 8 id ленты; «Загрузить ещё» добавляет следующие 8, не
  перезапрашивая уже показанные элементы.
- `resolveItems` параллелит только те id, которых нет в свежем кэше; лимит — 4
  одновременных запроса.
- Если сеть упала, а элемент есть в кэше (даже просроченном), показывается он с
  пометкой «показаны сохранённые данные»; если кэша нет — история учитывается в
  `failedIds`, а интерфейс сообщает, сколько историй не загрузилось.
- Ответы HN бывают `deleted: true`, `dead: true`, `type: 'comment'` или `null` —
  такие элементы пропускаются без дыр в нумерации.

## Стек

| Слой | Технологии |
|---|---|
| UI | React 19, TypeScript 6, собственные SVG-иконки, CSS с токенами |
| Сборка | Vite 8 |
| Шрифты | Inter Variable, JetBrains Mono Variable (локально через `@fontsource-variable`) |
| Unit/компонентные тесты | Vitest 5, jsdom, Testing Library, jest-dom, user-event |
| E2E | Playwright 1.66 (Chromium), перехват HN API через `page.route` |
| Линтер и типы | ESLint 10 (flat config, typescript-eslint, react-hooks), `tsc --noEmit` |
| PWA | Web App Manifest, service worker, Cache API |
| Поставка | Docker (multi-stage), nginx, docker compose |
| CI/CD | GitHub Actions: lint, types, unit, E2E, деплой на GitHub Pages |

## Быстрый старт

### Docker (одна команда)

```bash
docker compose up --build
```

Откройте <http://localhost:8080>. Контейнер собирает Vite-бандл и раздаёт его через
nginx с gzip, security-заголовками (CSP разрешает `connect-src` к
`hacker-news.firebaseio.com`) и корректным кэшированием.

### Локально

Нужен Node.js 22+ и доступ к `https://hacker-news.firebaseio.com`.

```bash
npm ci
npm run dev          # http://localhost:5174
```

Production-сборка и предпросмотр:

```bash
npm run build
npm run preview      # http://localhost:4174
```

> `.env` и API-ключи не нужны: Hacker News Firebase API публичный и не требует авторизации.

## Скрипты

| Команда | Назначение |
|---|---|
| `npm run dev` | dev-сервер Vite |
| `npm run build` | `tsc --noEmit` + production-сборка |
| `npm run preview` | локальный просмотр `dist` |
| `npm run lint` | ESLint |
| `npm run typecheck` | проверка типов |
| `npm test` | Vitest (unit + компонентные) |
| `npm run test:e2e` | Playwright E2E (сам поднимает preview) |

Для Playwright локально используется системный Chromium, если он есть
(`/usr/bin/chromium` или переменная `PLAYWRIGHT_CHROMIUM_EXECUTABLE`); в CI
устанавливается браузер Playwright.

## Тесты и качество

- **71 unit/компонентный тест** в 6 файлах:
  - `domain/format.test.ts` — склонения, форматирование чисел, относительное время
    (минуты/часы/дни/даты, будущее время), домены;
  - `data/hnApi.test.ts` — нормализация историй, Ask HN, небезопасные схемы URL,
    удалённые/мёртвые записи, ошибки HTTP, битый JSON, сеть, отмена;
  - `data/cache.test.ts` — запись/чтение, повреждённые данные, TTL и границы,
    очистка только своих ключей, недоступное хранилище;
  - `data/bookmarks.test.ts` — сохранение/загрузка, дубликаты, мусор, toggle/remove;
  - `data/feedService.test.ts` — свежий/просроченный/повреждённый кэш, `force`,
    fallback на устаревшие данные, лимит параллельности, порядок, `failedIds`/`skippedIds`;
  - `App.test.tsx` — первая страница и догрузка, переключение лент, закладки между
    запусками, ошибка и повтор, частичный сбой, свежий кэш без сети, устаревший кэш
    с предупреждением, события online/offline.
- **4 E2E-сценария Playwright** с детерминированным моком HN API: пагинация до конца
  ленты и смена разделов, закладки через перезагрузку, ошибка сети и восстановление,
  полноценная офлайн-работа (service worker + кэш ленты + закладки).

```bash
npm run lint && npm run typecheck && npm test && npm run test:e2e
```

CI (`.github/workflows/ci.yml`) запускается на каждый push и pull request: джобы
`quality` (ESLint, TypeScript, Vitest) и `e2e` (Playwright с загрузкой отчёта).
После успешных проверок push в `main` собирает и публикует сайт на GitHub Pages.

## Структура

```
pulse-hn/
├── src/
│   ├── domain/              # типы, ленты, форматирование + тесты
│   ├── data/                # hnApi, feedService, cache, bookmarks + тесты
│   ├── state/               # useFeed, useOnline
│   ├── ui/                  # StoryCard, SVG-иконки
│   ├── test/                # setup и in-memory хранилище
│   ├── App.tsx              # шапка, разделы, лента, закладки
│   └── styles.css           # тёмная тема, адаптив, reduced-motion
├── e2e/pulse.spec.ts        # Playwright-сценарии с моком HN API
├── public/                  # icon.svg, manifest.webmanifest, sw.js
├── docs/screenshots/        # скриншоты для README и портфолио
├── Dockerfile               # multi-stage: node build → nginx
├── docker-compose.yml       # запуск одной командой
├── nginx.conf               # SPA-fallback, кэш, gzip, CSP с HN API
└── .github/workflows/ci.yml # lint, types, unit, E2E, deploy Pages
```

## Ограничения

- Hacker News API не имеет официального SLA и ключей; при жёстких rate-limit или
  недоступности Firebase приложение работает только на кэше и закладках.
- Показываются только списки историй: ветки комментариев и профили не загружаются.
- Кэш живёт в `localStorage` одного браузера (обычно ~5 МБ): при сотнях открытых
  страниц старые записи историй не вытесняются автоматически.
- Переключение ленты всегда начинается с первой страницы; позиция прокрутки между
  разделами не сохраняется.
- Реализован не фоновый stale-while-revalidate, а TTL-кэш с откатом на устаревшие
  данные при ошибке сети: после истечения TTL запрос идёт в сеть, и до ответа
  показывается кэш.
- Service worker обновляет оболочку по версии `CACHE` в `public/sw.js`; при изменении
  стратегии кэширования версию нужно поднимать вручную.

## Roadmap

- [ ] ветка комментариев с ленивой загрузкой;
- [ ] фоновый stale-while-revalidate для лент с индикатором свежести;
- [ ] поиск по закладкам и импорт/экспорт списка;
- [ ] настраиваемый размер страницы и бесконечная прокрутка;
- [ ] вытеснение старых записей кэша по LRU;
- [ ] установка PWA-иконок 192/512 px для стора.

## Лицензия

MIT — см. [LICENSE](LICENSE).
