# PROJECT CONTEXT: predictions

## Стартовый промт для нового диалога
```text
Ты работаешь с проектом predictions (Java 21, Spring Boot, PostgreSQL, Telegram Bot + Mini App).
Перед любыми изменениями прочитай файл PROJECT_CONTEXT.md целиком и опирайся на него как на источник контекста.

Что где находится:
- backend: src/main/java/zhigalin/predictions
- miniapp frontend: src/main/resources/static/miniapp
- SQL схема: src/main/resources/tablesInit.sql
- скрипты локального запуска: scripts/
- деплой и прод-окружение: deploy/
- документация/примеры: docs/

Подключения (секреты только в gitignored env, не коммитить):
- см. раздел «Env-файлы» и таблицу `${SPRING_DATASOURCE_URL:}` / `${BOT_TOKEN:}` / …
- LOCAL: deploy/local.env (+ application-local.yml)
- PROD: deploy/predicts.env (+ application-prod.yml)
- деплой/DynDNS: deploy/deploy.env, deploy/duckdns.env

Механизмы запуска:
- локально bot+miniapp: ./scripts/run-local.sh
- локально только бот: ./scripts/run-bot-only.sh
- сборка jar: `mvn package -DskipTests` (или с тестами: `./mvnw test` / `./mvnw package`)
- деплой на прод: сборка на odyssey по опросу `master` (см. раздел «Запуск и деплой»), аварийно — `./deploy/upload-jar.sh` с ноутбука по LAN
- прод: systemd unit predicts (+ caddy / net-refresh — см. deploy/)
- cold-standby: бэкап primary→VPS (jar/дамп); авто-failover **выключен** — прод только на Odyssey (`deploy/disable-vps-failover.sh`) — см. «Отказоустойчивость»

Обязательное правило:
- если в проект добавлен новый код/фича/скрипт/конфиг/эндпоинт/процесс запуска, ОБЯЗАТЕЛЬНО обнови PROJECT_CONTEXT.md в этом же изменении (что добавлено, где лежит, как запускать/использовать).
- версия miniapp в UI — git short hash из maven-сборки (см. раздел «Версия miniapp»); после deploy проверяй подпись `ver. …` на главном экране.
- В PROJECT_CONTEXT.md НЕ писать: IP, домены, токены, пароли, SSH-порты/алиасы, пути с домашними логинами, данные роутера.
- **Не пушить и не деплоить автоматически** после каждого изменения: сначала уточни в чате у Никиты. Часто нужно добрать ещё правки и задеплоить всё одним скопом (`git push` / Actions / `todaypub` — только по явной просьбе).
```
## Кратко о проекте
- `predictions` — сервис прогнозов матчей АПЛ.
- Интерфейсы: Telegram-бот + Telegram Mini App.
- Данные хранятся в PostgreSQL, базовые таблицы описаны в `src/main/resources/tablesInit.sql`.
- Стек: Java 21, Spring Boot 3.3, JDBC (без JPA), Unirest, Telegram Bots 6.9, vanilla JS/CSS/HTML в miniapp.

## Структура проекта
- `src/main/java/zhigalin/predictions/telegram` — команды и обработка апдейтов Telegram-бота.
- `src/main/java/zhigalin/predictions/miniapp` — REST API и auth для Telegram WebApp (`X-Telegram-Init-Data`).
- `src/main/java/zhigalin/predictions/service` — бизнес-логика (матчи, прогнозы, уведомления, синхронизация).
- `src/main/java/zhigalin/predictions/service/odds` — **`OddsService`**: коэффициенты через общий `EspnScoreboardClient` **по диапазону дат матчей** (`dates=YYYYMMDD-YYYYMMDD`), TTL 60с (`ensureFresh`), сохранение в БД; матчевый тотал (`overUnder`) + индивидуальные тоталы команд (ESPN propBets `Team Total Goals` через `EspnTeamTotalsClient`).
- `src/main/java/zhigalin/predictions/service/predict` — скоринг (`ScoringMode`), **`FlooredPointsService`** (скользящий пол), FT recalc.
- `src/main/java/zhigalin/predictions/service/event` — матчи; **`CupMatchSyncService`** (кубки ESPN); **`UserWeekBonusMatchService`** (персональный бонус тура).
- `src/main/java/zhigalin/predictions/recommender` — **рекомендатор ставок**: сезон-снимок из FT в БД + Understat/FotMob per-match xG (`fixture_xg`) + ESPN season xG fallback + SoccerSTATS enrich → Poisson-модель → кэш в БД; single-flight refresh, batch writes.
  **Stats-first soft blend** (`MarketScoreMatrix`): при наличии коэффициентов λ = смесь fit-к-рынку и статы (до 50%, thin режет); Poisson + Dixon–Coles ρ=−0.13 + cell weights → **model** (мода/1X2 до soft); итоговый 1X2 = 60% model + 40% рынок, затем IPF; **tip для игры** — max ожидаемых очков EPL по soft-матрице; shadow — чистый рынок. Без коэффициентов — stats/xG/H2H + DC. Рекомендуемый счёт в игре — **EV** (`ScorePicker`, EPL 4/2/1/−1), не мода: на 3 сезонах АПЛ это +0.14…+0.20 очка за матч (95% ДИ +0.02…+0.26), см. `docs/recommender-backtest.md`; один выбор подходит и для «бонусных» очков (совпал в 100% матчей). `scoreProbability` — вероятность именно рекомендованного счёта; самый вероятный счёт и ожидаемые очки есть в `PoissonScoreModel.Result` и в тексте объяснения. Регрессия на истории: `RecommenderBacktestTest` (запуск с `BACKTEST_DIR=<папка с E0*.csv football-data.co.uk>`).
- `src/main/java/zhigalin/predictions/service/api` — `ApiClient` (Telegram, ESPN summary TTL 8с, lineups только ESPN); **`EspnScoreboardClient`** — eng.1 и cup leagues (`eng.fa`, `eng.league_cup`, `uefa.*`); **`EspnTeamTotalsClient`** — team total goals lines; **`EspnTeamRosterService`** — season leaders; **`EspnTeamSeasonStatsService`** — командные сезон-статы (владение/удары/CS/xG, TTL 6ч). ESPN scoreboard больше не принимает диапазон `dates=YYYYMMDD-YYYYMMDD` (всегда 400, проверено 2026-10-10): `EspnScoreboardClient.fetchScoreboard(from, to)` запрашивает по одному дню (до 14) и склеивает events; одиночный `dates=YYYYMMDD` работает. ESPN site JSON: хост **`site.web.api.espn.com`** (не `site.api` — Akamai с Odyssey часто даёт 403), UA `predictions-bot/1.0`; core stats — `sports.core.api.espn.com`.
- `src/main/java/zhigalin/predictions/telegram/MatchMessageFormatter` — единый формат строк матча для `/today`, `/tour`, upcoming.
- `src/main/java/zhigalin/predictions/util/TelegramMarkdownV2` — escape caption для Unirest `sendPhoto` / `sendAnimation`.
- `src/main/java/zhigalin/predictions/repository` — JDBC/DAO слой (узкие выборки матчей/прогнозов, batch `updatePoints`).
- `src/main/java/zhigalin/predictions/config` — конфигурация, в т.ч. **`MatchOddsSchemaMigration`**, **`BettingRecommenderSchemaMigration`**, **`DeploymentInfoService`**, **`RecommenderWarmupOnStartup`** (`@Async` ensure рекомендаций текущего тура; `predictions.startup.warm-recommender`, default true).
- `src/test/java` — юнит-тесты (scoring, ordering, formatters, updateByMatch batch, recommender single-flight); запуск: `./mvnw test`.
- `src/main/resources/static/miniapp` — клиентская часть Mini App (`index.html`, `js/app.js`, `css/app.css`, `js/live-event-ru.js`).
- `scripts` — локальный запуск, dev HTTPS, утилиты.
- `deploy` — конфиги и сценарии деплоя/прод запуска (секреты — только `*.env`, в git только `*.example`).
- `docs` — артефакты документации (`live-pitch-preview.svg`).
- `docs/openapi/miniapp-api.yaml` — OpenAPI-спека нашего Mini App API (`/api/miniapp`); `docs/openapi/espn-upstream.yaml` — ESPN-эндпоинты, которые вызывает приложение.

## Подключения и профили
- `application.yml` — базовый конфиг (placeholders `${ENV_VAR:default}`).
- `application-local.yml` — профиль `local` (`spring.profiles.active=local`).
- `application-prod.yml` — профиль `prod` (`spring.profiles.active=prod`).
- `src/main/resources/static/miniapp/live_event_ru_translation.json` — RU-перевод live-комментариев ESPN; грузится через `js/live-event-ru.js`.

### Env-файлы (значения НЕ в git; в репо только `*.example`)

| Файл (gitignore) | Пример | Кто читает | Назначение |
|------------------|--------|------------|------------|
| `deploy/local.env` | `deploy/local.env.example` | `scripts/run-local.sh`, `prepare-idea-debug.sh` (`source`) | локальный/dev запуск |
| `deploy/local-https.env` | генерируется скриптами | `run-local.sh` / IDEA | временный cloudflared URL |
| `deploy/predicts.env` | `deploy/predicts.env.example` | systemd `EnvironmentFile=` на проде | прод-секреты бота/БД/Mini App |
| `deploy/deploy.env` | `deploy/deploy.env.example` | `deploy/upload-jar.sh` | куда деплоить (SSH host, APP_DIR) |
| `deploy/duckdns.env` | `deploy/duckdns.env.example` | `predictions-net-refresh` на проде / failover | DynDNS token + обновление IP/UPnP |
| `deploy/backup.env` | `deploy/backup.env.example` | `backup-to-vps.sh` на домашнем сервере | куда слать cold-standby (VPS_SSH, dirs) |
| `deploy/orchestrator.env` | `deploy/orchestrator.env.example` | `orchestrator.sh` на VPS | пороги failover/failback, AUTO_* флаги |

Создать: `cp deploy/<name>.env.example deploy/<name>.env` и заполнить. **Не коммитить** `*.env` (кроме `*.example`).

### Маппинг env → Spring / код (как в yml)

Формат как в `application.yml`: `${ИМЯ_ПЕРЕМЕННОЙ:}` или `${ИМЯ:default}`.

| Env-ключ | Куда попадает | Где задавать |
|----------|---------------|--------------|
| `${SPRING_DATASOURCE_URL:}` | `spring.datasource.url` | `local.env` / `predicts.env` (prod может брать url из `application-prod.yml`) |
| `${SPRING_DATASOURCE_USERNAME:admin}` | `spring.datasource.username` | обычно default; при необходимости env |
| `${SPRING_DATASOURCE_PASSWORD:}` | `spring.datasource.password` | `local.env` / `predicts.env` |
| `${BOT_USERNAME:}` | `bot.username` | `local.env` / `predicts.env` |
| `${BOT_TOKEN:}` | `bot.token` | `local.env` / `predicts.env` |
| `${BOT_CHAT_ID:}` | `bot.chatId` (чат/группа бота) | `local.env` / `predicts.env` |
| `${BOT_WEBAPP_URL:}` | `bot.webAppUrl` (кнопка Mini App) | `local.env` / `predicts.env` / `local-https.env` |
| `${ADMIN_CHAT_ID:}` | `chatId` (panic + admin-эндпоинты miniapp) | `local.env` / `predicts.env` |
| `${MINIAPP_DEV_TELEGRAM_ID:}` | `miniapp.dev-telegram-id` (только local) | `local.env` |
| `${SEASON:2026}` | `season` | опционально env |
| `${SPRING_PROFILES_ACTIVE:}` | профиль Spring | `predicts.env` → обычно `prod` |
| `PUBLIC_HTTPS_URL` / `PUBLIC_DOMAIN` / `HTTPS_PORT` / `APP_PORT` | Caddy / menu URL (не Spring напрямую) | `predicts.env` |
| `DUCKDNS_DOMAIN` / `DUCKDNS_TOKEN` / `DUCKDNS_FULL` / `PUBLIC_IP` | скрипт обновления DynDNS | `duckdns.env` |
| `DEPLOY_SERVER` / `DEPLOY_APP_DIR` / `DEPLOY_REMOTE_SUDO` | `upload-jar.sh` | `deploy.env` |

Связка: значения из env подхватываются Spring Boot как environment variables (systemd `EnvironmentFile`, или `source deploy/local.env` перед `java`/`mvn`).

## База данных
- URL/user/password — через `${SPRING_DATASOURCE_*}` (см. таблицу выше).
- Имена БД по умолчанию: local `predicts_local`, prod `predicts_prod` (см. `application-*.yml`).
- Реальные пароли только в gitignored `deploy/*.env`.

**Таблица `match` (важные поля сверх базовой схемы):**
- `espn_id` — ESPN event id (заполняется уже на стадии `pre`).
- `live_score_message_id` — id Telegram-сообщения live-счёта (переживает рестарт).
- `odd_home`, `odd_draw`, `odd_away` — коэффициенты 1/X/2 (`NUMERIC(6,2)`), заполняются `OddsService`, читаются в miniapp и разборе тура.
- `odd_over_under` — линия тотала матча; `odd_home_total` / `odd_away_total` — индивидуальные тоталы.
- `ht_home` / `ht_away` — счёт первого тайма (nullable); на FT из ESPN `competitors.linescores[0]`, иначе summary `header.competitions[0].competitors[].linescores`; `0:0` валиден; mapper через `getObject`.
- `starts_at` — kickoff (бывш. `local_date_time`); `home_score` / `away_score` (бывш. `*_team_score`); `id` — внешний id матча (бывш. `public_id` на `match`/`cup_match`/`teams`).
- `finished_at` — время фиксации FT для скользящего пола очков.
- `cup_match` — кубковые матчи с участием клубов АПЛ; `predict.cup_match_id` — прогноз на них; AET/пен. — `aet_home`/`aet_away`/`pen_home`/`pen_away`.
- Кубковые команды сопоставляются с клубами АПЛ по ESPN team id через `EspnTeamLogos` (не по коду: коды ESPN коллидируют — `BRI` у Bristol Rovers, Brighton это `BHA`). Новый клуб АПЛ обязательно добавить в `EspnTeamLogos` (иначе матчи с клубами вне АПЛ в кубке не попадут в `cup_match`) и в литеральный набор ESPN id в `deploy/server-deploy.sh` (`live_matches`), иначе охрана деплоя не дождётся его кубкового live.
- `user_week_bonus_match` — персональный бонус-матч тура (user_id, week_id → match_id).
- Миграция колонок: `SchemaColumnRename` (идемпотентный `RENAME COLUMN`) в `DBConfig` до `tablesInit.sql`, плюс в `CupMatchesSchemaMigration` / `MatchOddsSchemaMigration` / `BettingRecommenderSchemaMigration`. DDL новых имён в `tablesInit.sql`. Miniapp JSON DTO по-прежнему отдаёт `publicId` (FE).
- Миграция: `MatchOddsSchemaMigration`, `CupMatchesSchemaMigration` + `ALTER`/`CREATE` в `tablesInit.sql`.
- Переименование кубковых объектов `bonus_match` → `cup_match` (недельный бонус `user_week_bonus_match` не меняется): `CupSchemaRename.apply` одним `DO $$`-блоком переименовывает таблицу, колонку `predict.bonus_match_id` → `cup_match_id`, ограничения и PK таблицы (`bonus_match_*` → `cup_match_*`), индекс `unique_predict_bonus` → `unique_predict_cup` и ограничение `predict_match_xor_bonus` → `predict_match_xor_cup`. Вызывается первым шагом `CupMatchesSchemaMigration` и в `DBConfig` до `tablesInit.sql`: Spring создаёт бин миграции раньше `DataSourceInitializer`, поэтому переименование должно стоять в обоих местах (повторный вызов ничего не делает). На пустой базе ничего не делает. Инвариант: имена `unique_predict_cup`/`predict_match_xor_cup` должны совпадать в `CupMatchesSchemaMigration` и `CupSchemaRename`, иначе миграция создаст дубли. Откат кубковых объектов (проверен на копии прода, PostgreSQL 18): старый jar создаёт пустые `bonus_match` и `predict.bonus_match_id`, поэтому откат выполнять до запуска старого jar. Скрипт проверяет, что `bonus_match` пуста и `predict.bonus_match_id` отсутствует, и иначе останавливается. Запуск: `psql -v ON_ERROR_STOP=1 -f scripts/rollback-cup-match.sql`.

**Рекомендатор ставок (DB+ESPN snapshot + cache):**
- `users.betting_recommender_enabled` — per-user toggle (default `false`).
- `recommender_team_stats` — снимок команды на тур: scored/conceded (overall/home/away), xG/xGA/xGD, `extended_json` (…); источник — DB FT + Understat/FotMob `fixture_xg` (+ ESPN season xG fallback) + SoccerSTATS enrich.
- `recommender_league_snapshot` — средние лиги home/away scored/conceded на тур.
- `fixture_xg` — кэш per-match xG: сначала Understat `datesData` (когда онлайн), иначе FotMob matchDetails; join по `match_id` (join home+away + kickoff ±36ч, ровно одна FT-строка; ≤25 новых HTTP/refresh; пустой ответ кэш не затирает).
- `match_recommendation` — готовый прогноз счёта + explanation JSON на `match_id`; `expected_home`/`expected_away`; при kickoff копируется в `kickoff_home` / `kickoff_away` / `kickoff_frozen_at` (не перезаписывается refresh тура).
- Миграция: `RecommenderTableRename` (`footystats_*` → `recommender_*`, `api_football_fixture_xg` → `fixture_xg`) + `SchemaColumnRename` в `DBConfig` до `tablesInit.sql` и в `BettingRecommenderSchemaMigration`; DDL новых имён в `tablesInit.sql`.

**Дедуп уведомлений:**
- `notification_weekly_results_sent` (по `week_id`)
- `notification_reminder_sent` (по `user_id + match_id + reminder_minutes`)

## Прод-окружение (без секретов)
- Прод (primary) крутится на домашнем сервере: Spring Boot jar + PostgreSQL + Caddy (HTTPS на нестандартном порту).
- Публичный URL Mini App и SSH/доступ — только в локальных env / SSH config оператора, не в репозитории.
- Typical units на primary: `predicts`, `caddy`, `predictions-net-refresh.timer` (DynDNS + UPnP), `predictions-backup.timer` (cold-standby на VPS), опционально `disable-wifi`.
- Сертификат primary: Let's Encrypt через DNS-01 (acme.sh + DuckDNS); файлы сертификатов на сервере вне git.
- С домашней Wi‑Fi нужен **split-DNS на Keenetic** (`ip host predicts.duckdns.org 192.168.1.38` + `system configuration save`). Keenetic не делает hairpin на проброшенный 443 из LAN — без локальной A-записи miniapp с Wi‑Fi не откроется, хотя с LTE порт 443 с WAN доступен. Инструкция: `deploy/keenetic-split-dns.md`, проверка: `./deploy/check-miniapp-dns.sh`. Для `onchess.online` запись уже обычно есть — добавьте такую же для `predicts.duckdns.org`.
- `application.yml` / `application-prod.yml` упаковываются в jar (Maven resources из корня репо) — на сервере рядом с jar дублировать не обязательно, но не мешает.
- Ветка продакшен-кода: **`master`** (бывший `v2-lite` влит и удалён).

## Отказоустойчивость (cold-standby + оркестратор)
Цель: если домашний primary недоступен — быстро поднять тот же бот/Mini App на VPS с относительно свежей БД; когда primary оживёт — вернуть нагрузку домой. **Бот Telegram может быть только в одном месте** (один long-polling).

### Роли
| Узел | Роль | Что крутится |
|------|------|----------------|
| Домашний сервер | primary | `predicts`, `caddy`, бэкап-таймер → VPS |
| VPS | cold-standby (без прода) | бот и Caddy **остановлены**; `predictions-orchestrator.timer` **disabled** (политика Odyssey-only); хранит дампы/jar/env для ручного восстановления |

### Бэкап primary → VPS
- Скрипт: `deploy/backup-to-vps.sh` (на primary).
- Unit/timer: `deploy/predictions-backup.service` + `deploy/predictions-backup.timer` (каждые **2 часа** + после boot).
- Конфиг: `deploy/backup.env` (gitignore; пример `backup.env.example`).
- Что копируется: `pg_dump` plain SQL gzip (совместимость major PG primary→VPS; custom `-Fc` с нового major на старый не восстанавливается), jar, `predicts.env` → `predicts.env.odyssey`, `duckdns.env`, `odyssey-endpoint.env`, скрипты failover/failback/orchestrator.
- На VPS бот при бэкапе **не** стартует; если вдруг active — скрипт останавливает.
- Логи: `logs/backup-to-vps.log` + `journalctl -u predictions-backup`.
- RPO ≈ до 2 часов (интервал таймера). Ручной прогон: `./deploy/backup-to-vps.sh`.

### Оркестратор (на VPS, не на primary)
- **Отключить failover полностью** (только Odyssey): на VPS `sudo deploy/disable-vps-failover.sh` — stop+disable `predictions-orchestrator.timer`, stop `predicts`/`caddy`, `state=odyssey`, `AUTO_FAILOVER=false`, `AUTO_FAILBACK=false`. Бэкап primary→VPS можно оставить (jar/дамп для ручного восстановления).
- Скрипт: `deploy/orchestrator.sh`.
- Unit/timer: `deploy/predictions-orchestrator.service` + `deploy/predictions-orchestrator.timer` (каждые **10 минут**).
- Конфиг: `deploy/orchestrator.env` (gitignore; пример `orchestrator.env.example`).
- Проверки primary: SSH + `curl` miniapp на localhost primary; запасной внешний HTTPS на endpoint из `odyssey-endpoint.env`.
- Состояние: каталог state на VPS (`odyssey` \| `vps`, счётчики fail/ok).
- Пороги по умолчанию: **3** подряд fail → failover; **3** подряд ok при primary=vps → failback (`FAILURES_BEFORE_FAILOVER` / `SUCCESSES_BEFORE_FAILBACK`).
- `AUTO_FAILOVER` / `AUTO_FAILBACK` — можно выключить автопереключение (останутся алерты).
- Telegram: только при проблемах и реальном failover/failback (`ADMIN_CHAT_ID` / `BOT_TOKEN` из `predicts.env.odyssey`). В штатном режиме (всё ок) сообщений нет.
- Логи: `logs/orchestrator.log` + `journalctl -u predictions-orchestrator`.
- RTO ≈ ~30 мин при дефолтных порогах (3×10 мин) + время restore/старта.

### Failover / failback
| Скрипт | Где запускать | Что делает |
|--------|---------------|------------|
| `deploy/failover-to-vps.sh` | VPS (root) | stop primary → restore dump → DynDNS → Caddy `:443`+`:8443` → `predicts` → force Telegram menu URL |
| `deploy/failback-to-odyssey.sh` | VPS (root) | stop VPS bot → DynDNS на IP primary → SSH start `caddy`+`predicts` на primary → state=odyssey |

Ручной вызов тех же скриптов допустим, если оркестратор выключен или нужен срочный переключатель.

### Важно
- Не поднимай `predicts` одновременно на primary и VPS.
- **Mini App после failover:** с домашней Wi‑Fi split-DNS на роутере часто резолвит публичный hostname на LAN primary (он уже down) — с телефона в той же сети Mini App «не открывается». Проверка: **мобильный интернет**, не домашний Wi‑Fi; либо временно убрать локальную A-запись. На VPS Caddy слушает и `:443`, и `:8443` (старая кнопка Telegram с портом primary).
- После ручных экспериментов сверь state оркестратора и DNS; при сомнении смотри логи и Telegram-алерты.
- VPS — запасной контур (мало RAM): не использовать как постоянный primary без нужды.

## Запуск и деплой
- Локально (бот + miniapp + dev HTTPS): `./scripts/run-local.sh`
- `scripts/run-local.sh` подхватывает `deploy/local.env` и `deploy/local-https.env` как переменные окружения (через `source`), а не как Spring config-файлы.
- `scripts/run-local.sh` автоматически использует `~/.local/bin/cloudflared`, если `cloudflared` не найден в системном `PATH`.
- Для one-click Debug в IntelliJ IDEA добавлены shared run-конфиги в `.run/`:
  - `01 Prepare Local HTTPS` → запускает `scripts/prepare-idea-debug.sh` (обновляет `deploy/local-https.env` и `deploy/local-https.properties` через cloudflared и принудительно обновляет Telegram menu button на актуальный `BOT_WEBAPP_URL`);
  - `02 Predictions Local Debug` → Spring Boot Debug (profile `local`) с pre-launch шагом `01 Prepare Local HTTPS`, JDBC через SSH-туннель (см. `scripts/ssh-tunnel-prod-db.sh`) и автоподхватом `optional:file:./deploy/local-https.properties`.
- Локально только бот: `./scripts/run-bot-only.sh`
- Ручная сборка: `mvn package -DskipTests`
- Деплой (сборка на odyssey, опрос `master`): GitHub Actions (`ci.yml`) только тестирует и собирает (job `build`, тесты Java и Mini App JS). Таймер `predicts-deploy-poll.timer` на odyssey раз в 5 минут запускает `deploy/poll-master.sh`: берёт последний успешный push-ран `ci.yml` на `master` через публичный API GitHub (токен не нужен, лимит около 60 запросов в час), сравнивает с установленным коммитом и, если есть новые изменения приложения, пишет sha в `requested` и запускает `predicts-deploy.service`. Если между коммитами не менялись `src`, `pom.xml`, `application*.yml`, только отмечает коммит установленным без перезапуска.
  - Ручной запуск сборки коммита: `ssh odyssey 'echo <sha> > ~/.local/state/predicts-build/requested && sudo systemctl start --no-block predicts-deploy.service'`. Проверка опроса без действий: `~/predictions/deploy/poll-master.sh --dry-run`.
  - Установка: `deploy/server-deploy.sh` (сервис `predicts-deploy.service`). На odyssey скрипты работают из стабильных копий `~/predictions/deploy/` (ставятся вручную из git: `git show <sha>:deploy/<file>`). Клон для сборки: `~/predictions-src` (публичный репозиторий, без токена). JDK: `~/jdk/jdk-21.0.12.1+1`. Кэш Maven `~/.m2` переносится с ноутбука по LAN (`rsync`), потому что Maven Central с odyssey отдаёт около 50 КБ/с.
  - Скрипт установки: блокировка, ожидание live с клубами АПЛ — любой live в `eng.1`; в кубках (`eng.fa`, `eng.league_cup`, `uefa.champions`, `uefa.europa`, `uefa.europa.conf`) если **хотя бы у одной** стороны ESPN team id входит в литеральный набор в `live_matches` (`deploy/server-deploy.sh`) — копия `EspnTeamLogos.ESPN_ID_BY_CODE`, при добавлении клуба в `EspnTeamLogos` обновлять и этот набор; далее проверка sha в `origin/master`, `checkout`, `mvnw package` (nice/ionice), `unzip -tq`, охрана по матчам повторно перед остановкой, замена jar с `.bak`, проверка `/miniapp/` и строки `Started PredictionsApplication` после момента старта. При провале — откат на `.bak`, маркер `failed`, алерт в Telegram.
  - Статусы в `~/.local/state/predicts-build/status`: idle, waiting, building, installing, failed. Маркеры `installed`, `failed`, `requested`.
  - Health check не доказывает рендер карточек: `/miniapp/` 200 и строка запуска не проверяют драйвер Playwright.
  - `predicts.service` ставится только вручную (шаблон `deploy/predicts.service`), CI на него не реагирует.
  - Откат на более старый коммит опрос не делает: кандидат, являющийся предком установленного, пропускается.
  - Сбой `git fetch` не помечает коммит неудачным, на следующем тике попытка повторяется. `failed` ставится только при реальной ошибке (не master, сборка, jar, health check).
### Скрипты (`deploy/`)
| Скрипт / unit | Назначение |
|---------------|------------|
| `upload-jar.sh` | Аварийный деплой с ноутбука по LAN: локальная сборка + scp jar + `sudo -n systemctl restart predicts`; установка unit в `/etc/systemd` — best-effort (без TTY) |
| `setup-github-actions-secrets.sh` | Запись GitHub Actions secrets из `deploy.env` + CI-ключа |
| `predicts.service` | Шаблон systemd unit приложения (ставится вручную, не CI) |
| `server-deploy.sh` + `predicts-deploy.service` | Сборка коммита на odyssey по запросу, охрана по матчам, откат |
| `poll-master.sh` + `predicts-deploy-poll.timer` | Раз в 5 минут проверяет успешный CI на master и запрашивает установку |
| `Caddyfile` / `caddy.service` | HTTPS reverse-proxy к приложению |
| `backup-to-vps.sh` | Дамп БД + jar/env → VPS standby |
| `predictions-backup.service` / `.timer` | Таймер бэкапа на primary (2ч) |
| `orchestrator.sh` | Health + авто failover/failback + Telegram (на VPS) |
| `predictions-orchestrator.service` / `.timer` | Таймер оркестратора на VPS (10 мин) |
| `disable-vps-failover.sh` | Выключить авто-failover на VPS (только Odyssey) |
| `failover-to-vps.sh` | Аварийный старт прода на VPS |
| `failback-to-odyssey.sh` | Возврат прода на primary |
| `backup.env.example` / `orchestrator.env.example` | Шаблоны конфигов (реальные `*.env` в gitignore) |
| `keenetic-split-dns.md` | Split-DNS на Keenetic для miniapp из домашней Wi‑Fi |
| `check-miniapp-dns.sh` | Проверка DNS + HTTP miniapp с клиента |

### Скрипты (`scripts/`)
| Скрипт | Назначение |
|--------|------------|
| `run-local.sh` | Локальный jar + cloudflared HTTPS для Telegram Mini App |
| `run-bot-only.sh` | Только бот |
| `dev-https.sh`, `https-env.sh` | Настройка HTTPS-туннеля |
| `prepare-idea-debug.sh` | IDEA: cloudflared + обновление menu button |
| `ssh-tunnel-prod-db.sh` | SSH-туннель к удалённой БД для локального debug |
| `verify-timezone.sh` | Проверка TZ |
| `poll-lineups.sh` | Retired stub (exit 0); составы только через ESPN в приложении |
| `fetch-team-logos.sh` | Сезонный bundle PNG: `static/img/teams/{id}.png` + `by-code/{CODE}.png`; клубы с FotMob id — FotMob первым, остальные ESPN; дубликаты md5 между кодами — отказ без перезаписи |
| `fetch-odyssey-logs.sh` | С этой машины: `journalctl -u predicts.service` по SSH (`odyssey`) → `predicts-YYYYMMDD-HHMMSS.log` в текущий каталог; symlink `~/bin/predicts-logs`; `predicts-logs [N] [--since …]`, env `OUT`/`SSH_HOST`/`UNIT` |

## Надёжность и бот
- Цвета формы: `EspnKitColors.load(summary, home|away)` берёт `rosters[].uniform` из сводки матча (та же кешированная `fetchEspnSummary`, при ошибке/отсутствии — null). Передаётся в GIF/видео гола как `homeKit`/`awayKit`. В HTML-сцене заливка карточки забившей стороны = `uniform.color` (если валидный hex), рисунок и акцент = `alternateColor` при разнице яркости ≥ 40, иначе производный `#1a1a1a`/`#ffffff`. Если кита нет — таблица `TEAMS`. На светлой заливке цифры счёта тёмные только при reveal ≥ 0.5 и непрозрачной заливке, в отмене (`disallowed`) — всегда белые. Java GIF-fallback кит не использует.
- Live-модалка (состав): футболка игрока — SVG, которую строит `jerseySvg` (`util.js`) из `uniform` сводки: тело = `kitColor`, отделка (воротник, манжеты) = `kitAlternateColor` при разнице яркости ≥ 40 (иначе контрастный цвет по `jerseyTextColor`), номер игрока по центру. Вратарь — нейтральный `#4a5560`. Фото ESPN (`jerseyImage`, stitcher) фронтенд больше не загружает; поле в API пока отдаётся и не удалено. `TeamFormationItem.kitAlternateColor` заполняется из `uniform.alternateColor`.
- Планировщик `@Scheduled` работает на пуле Boot из `application.yml` (`spring.task.scheduling.pool.size: 5`, файл есть и в jar, и в рабочем каталоге на odyssey). Своего бина `TaskScheduler` не задаём.
- Unirest: глобальные таймауты (connect 5 с, socket 15 с) задаются в `PredictionsApplication.main()` до `SpringApplication.run`, чтобы гарантированно выполниться раньше любого клиента. Отдельные вызовы со своим таймаутом по-прежнему переопределяют значения.
- `PredictionDao.findAllByCupMatchId` больше не глотает исключения БД: ошибка доходит до вызывающего (раньше таблица лидеров молча считала очки кубка нулём). Пустой результат по-прежнему даёт пустой список.
- `HtmlImageRenderer.renderHtml` удаляет временный каталог `notif-card-*` с html после скриншота (PNG возвращается вызывающему как раньше); `GoalEventGifRenderer` удаляет сырой GIF, если запись не удалась.
- `StartupNotifier`: при `ApplicationReady` шлёт в `ADMIN_CHAT_ID` хост, commit/branch, время старта (MSK), profile, port, java/os, pid, webAppUrl. Нужны `chatId` и `git.properties` (maven `git-commit-id` → `generateGitPropertiesFile=true`).
- `PanicSender`: дедуп одинаковых паник на 10 минут + root cause в тексте.
- `DataInitService`: адаптивный sync (30с при live/ближайших матчах, иначе 120с); early-exit через `hasPostponedMatches()` (SQL `EXISTS`) + `findOnlineMatches` (окно дат без `pst`); scoreboard — только через `EspnScoreboardClient`; при **любом** изменении суммы голов в live шлёт `sendLiveScoreUpdate`: при GIF — **одно** сообщение-анимация (`sendAnimation` первый гол, далее in-place `editMessageMedia`; caption = счёт/авторы); если GIF выкл/упал — edit текста. На **FT** (`becameFinished` / `sendFullTime`) — `removeLiveScoreNoise` удаляет live GIF/текст из чата. Авторы голов **без ассистов** (`listGoalScorers` / `Goal!` + `Own Goal by …` → `Name (авт.)`, в caption счётом после каждого гола: `0:1 Salah 23', 1:1 Foden 61'`; строк больше total → первые N); ↑total → «ГОЛ!», ↓total → «ОТМЕНЁН»; флаг `notification.goal-gif.enabled` / `NOTIFICATION_GOAL_GIF_ENABLED`); при входе в live и catch-up на FT — `BettingRecommendationService.freezeAtKickoffIfNeeded`; при переходе матча в `post/ft` — сразу `predictionService.updateByMatch` (очки не зависят только от LISTEN→`sendFullTime`), плюс очистка кэша составов через `ApiClient.evictLineups(publicId)`.
- Season-prep AF-методы удалены (команды/матчи/H2H больше не тянутся из API-Football). **Kickoff sync:** `matchDateTimeStatusUpdate` / `syncMatchTimesFromApi` / cron 08:50 — ESPN scoreboard на окно **до 14 дней** по уже существующим `ns`/`pst` строкам (match по `espn_id`, иначе home+away среди upcoming); меняет только `starts_at` / `ns`↔`pst` / пустой `espn_id`, **не** переписывает `id` и счёт. Матчи дальше 14 дней ждут, пока войдут в окно.
- **Lineups:** reminders / insights / live pitch — только ESPN summary rosters. `ApiClient.getLineups` — только in-memory cache (пустой, если ESPN не положил); AF удалён.
- **Логотипы без `media.api-sports.io`:** `CardLogos` и `TeamLogoCacheService` — classpath `{id}.png` / `by-code/{CODE}.png` → ESPN; неудачный fetch кэшируется 10 мин (не навсегда); AF CDN не запрашивается. Если всё пусто — `CardLogos` отдаёт SVG-monogram по коду клуба (warn в лог); GIF — AWT-monogram; `goal-scene.html` показывает текстовый crest-fallback при пустом/битом `src`.
- `DataInitService.newsInit()` (бот `/news`): TTL-кэш league RSS ~120с.
- `DataInitService` нормализует live-статус из ESPN scoreboard: halftime определяется по `status.type.detail/shortDetail/description` и сохраняется как `ht` (а не как `45'+...`), завершение — как `ft`.
- `DataInitService` сохраняет `espn_id` в `match` уже на стадии `pre` (не только `in`), чтобы можно было заранее использовать ESPN summary по конкретному событию.
- live-обновления счёта в Telegram редактируют одно сообщение на матч: ключ состояния строится с приоритетом `espnId` (fallback: `publicId`/пара команд), чтобы избежать дублей при разных источниках id.
- `message_id` live-сообщения хранится в БД (`match.live_score_message_id`), поэтому после рестарта приложения обновления продолжают редактировать старое сообщение, а не создавать новое.
- **Принудительный refresh анимации гола (in-place):** `NotificationService.refreshLiveScoreGoalAnimation(matchId)` пересобирает mp4/GIF текущего счёта и делает `editMessageMedia` по существующему `live_score_message_id` (если edit не вышел — `sendAnimation` + запись нового id; prev-счёт только из полного списка ESPN scorers или одностороннего счёта без espnId). Триггер: `POST /internal/live-score/matches/{publicId}/refresh-goal` — только прямой TCP loopback без `Forwarded`/`X-Forwarded-For` (через Caddy/публичный URL — 403). На проде: `curl -X POST http://127.0.0.1:${APP_PORT}/internal/live-score/matches/<id>/refresh-goal`.
- дедуп отправки итогов тура и remind-уведомлений вынесен в БД: `notification_weekly_results_sent` (по `week_id`) и `notification_reminder_sent` (по `user_id + match_id + reminder_minutes`), чтобы после рестарта не было дублей. У reminder сохраняется `telegram_message_id`; при следующем окне (60→40→20) предыдущее сообщение в ЛС удаляется и шлётся новое.
- Напоминания без прогноза: за 60/40/20 минут до kickoff; одна картинка на (матч, окно); `Set` predicted user ids; матч из notification без повторного `findByPublicId`. Caption: стартовый XI (ESPN summary rosters, monospace-колонки); предыдущее reminder-сообщение в ЛС удаляется. Caption уходит multipart-полем (не queryString).
- **Травмы/отсутствия:** `InjuryService` — FPL `bootstrap-static` (1 запрос на всю лигу, TTL 6ч; при ошибке TTL 30м) → fallback ESPN eng.1 `/injuries`. Фильтр трансферов/аренды/уходов. В API только `playerName` + `kind` (`injury` / `suspension` / `doubt` / `other`), без дат возвращения и длинных причин. **API-Football injuries не используется**. UI: `#score-modal` → блок «Отсутствия» (✕ травма, ▮ дисквал, ? сомнение).
- **Порядок списков матчей:** всегда `Match.BY_KICKOFF_THEN_ID` (kickoff ASC, затем `id`); DAO/MatchService/Telegram keyboards/miniapp сортируют одинаково.
- `MatchService`: team-scoped `findLastFinishedByTeamId` / `findNextByTeamId` (SQL LIMIT); `findFinishedMatches` / `findPastNonPostponedMatches` для points/H2H backfill.
- `PredictionService`: bulk `predictionsByMatchForUser`; FT/recalc через `updatePointsBatch`; scoring — `computePoints` с режимами **EPL** (4/2/1/−1), **EPL week-bonus** (5/3/2/0/−1), **CUP** (2/1/0/0).
- **Скользящий пол очков:** только **общий зачёт / график** — `running = max(0, running + points)` в порядке `coalesce(finished_at, starts_at)` (`FlooredPointsService` / `PointEventDao`). **Очки за тур** (leaderboard `?weekId=`, Telegram `/total N`, weekly card, live provisional тура) — **сырая сумма** `predict.points` (может быть отрицательной). Сырые `predict.points` не затираются.
- **Персональный бонус тура:** `user_week_bonus_match` — у каждого игрока свой случайный матч **только текущего** тура; выдача **один раз** при смене current week (`updateCurrent` → `onCurrentWeekRollover` → `assignForNewCurrentWeek`); строки на будущие туры удаляются; прошлые назначения остаются для скоринга/бейджа в архиве. UI не создаёт бонус при открытии чужого тура. С **5 тура** (`MIN_WEEK_ID`).
- **Кубковые матчи:** таблица `cup_match` (FA / Carabao / UCL / UEL / UECL), sync через `CupMatchSyncService` + ESPN multi-league scoreboard; для всех кубков дополнительно окно **30 дней** (раз в 30 мин; default board часто залипает); в матче ≥1 клуб АПЛ (**по `team_id` из ростера**, не по голому ESPN-коду); ingest: `TeamCodeMapper.fromEspnAbbreviation` (`MAN`→`MUN`, `MUN`→`BAY` для Bayern); **только `event.season.year == DataInitService.SEASON`** (ESPN FA часто залипает на SEASON−1 / финал прошлого розыгрыша); списки/purge с **`seasonStartDate()` = 1 авг SEASON**; purge удаляет pre-season, без EPL-link и ложные Bayern→Man United; прогнозы в `predict.cup_match_id`; без live-уведомлений о счёте; **cup FT** через `HtmlImageRenderer.createResultImage` (accent по турниру); очки в общий зачёт. ESPN `post` + `completed=false` (POSTPONED/CANCELED/SUSPENDED/ABANDONED, `EspnStatus`) → `pst` без счёта и очков, и для кубков, и для АПЛ; правка счёта ESPN после FT → пересчёт очков (АПЛ: ESPN опрашивается ещё 2 ч после FT). Кубки считаются **по основному времени (90 мин + компенсация)**: при доп. времени/серии в `home_score`/`away_score` лежит счёт после 90 минут (из `competitions[].details` ESPN, иначе последний снимок в основное время), счёт после ДВ и пенальти — в `aet_home`/`aet_away` / `pen_home`/`pen_away` (только для информации); FT-картинка тоже по 90 минутам. Mini App показывает кубковый матч до конца: счёт с ДВ (`MiniAppFormat.cupDisplayHome/Away`) + `scoreNote` «осн. время 1:1 · пен. 4:3» в карточках, live-модалке и разборе кубка. Mini App: карточки Home/Today с цветами турнира; `GET /api/miniapp/cups` + matches/review; live Общий зачёт учитывает in-play cup provisional.
- **Временный алиас `bonusMatchId`** (удалить в следующем релизе): клиенты с закешированным старым `app.js` читают и шлют `bonusMatchId`. Ответ мини-приложения содержит оба поля (`MatchItem.bonusMatchId()` = `cupMatchId`), в `PredictRequest` `@JsonAlias("bonusMatchId")`, в DELETE `/predictions` параметр `bonusMatchId`. Тесты: `CupMatchIdAliasTest`.
- `match.finished_at` проставляется при переходе в `ft` (для порядка пола).
- **`HtmlImageRenderer`**: все Telegram-карточки 1080×1080 HTML→PNG (Playwright/Chromium): сегодняшние матчи, напоминание без прогноза, FT EPL/кубки, weekly results, «твой прогноз». CSS: `src/main/resources/notification-cards/base.css`. Класс `card-narrow` (поля 90px, панели `min(900px,100%)`, `align-items: center`) — today/FT/weekly/predict; **reminder без сужения**. Chrome: `notification.cards.chromeExecutable` / `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` / `/usr/bin/google-chrome`. Семафор на 1 рендер. Превью: `./mvnw -Dtest=HtmlCardPreviewTest test` → `target/preview-cards/`.
- Legacy AWT `ImageRenderer` и `team_colors.json` удалены; карточки — только `HtmlImageRenderer`.
- `MiniAppService`: парсинг ESPN summary вынесен в `EspnSummaryParser` (статические чистые функции), RSS-новости команд — в `TeamNewsService`.
- `HtmlImageRenderer` разделён: HTML-вёрстка — `CardHtml`, логотипы — `CardLogos`; сам рендерер держит браузер и сборку view-model (все три с тестами).
- `NotificationService`: состояние live-сообщения — `LiveScoreState`, тексты напоминаний — `ReminderCaption` (с тестами).
  Статусы и окно прогноза — `MatchStatus`, округления/подписи — `MiniAppFormat` (оба с тестами).
- Сводка тура в общий чат: только картинка результатов тура; защита от повторной отправки на тот же `weekId`.
- `/start` и меню: кнопка «Открыть Mini App» первой.
- Telegram-команды матчей (`TodayMatchesCommand`, `TourNumCommand`, `UpcomingCommand`) форматируют строки через `MatchMessageFormatter`.
- `MiniAppMenuConfigurer` всегда инициализируется на старте; URL берется из `bot.webAppUrl` (с пустым default), чтобы системная кнопка меню Telegram гарантированно обновлялась после деплоя.

## Mini App API (`MiniAppController`, base `/api/miniapp`)
Все эндпоинты требуют `X-Telegram-Init-Data` (в local-профиле — `miniapp.dev-mode` + `dev-telegram-id`).

| Method | Path | Назначение |
|--------|------|------------|
| GET | `/profile` | Профиль, сезон, тур, `bettingRecommenderEnabled`, `admin`; для admin — ещё `dnsHint` |
| GET | `/profile/stats` | Статистика прогнозов пользователя по всем матчам (АПЛ и кубки: exact%/исход, средние очки, привычки П1/X/П2 + тотал прогноз/факт; `cupMatchCount`/`cupAvgPoints` для блока «Туры, бонусные и кубковые матчи»; `teams`: ср. очки по клубам АПЛ; лучший/слабый тур только по АПЛ; без сравнений с другими) |
| GET | `/profile/team/{teamCode}` | Профиль → «По командам» → модалка: сыгранные матчи команды и будущие с вашим прогнозом из `match` и `cup_match` (`UserPredictionStatsService.teamPredictions`); сверху ближайшие будущие, ниже сыгранные от новых к старым; сыгранный матч без прогноза показан как «прогноз не сделан» (очки пустые, в средние не входит); кубковые строки помечены `cup` и `competition` (код турнира для бейджа, как в списках кубков) и не получают ИИ-совет (счёт, свой прогноз, очки с учётом бонуса тура), совет ИИ на старте матча (`kickoff_*`) и его очки, средние очки остальных пользователей по матчу (обезличенно, только сделавшие прогноз), сводка «вы / ИИ / остальные». Считается в `UserPredictionStatsService.teamPredictions` на той же выборке, что и список по командам, поэтому средние совпадают. Исключение из принципа «обезличенно»: тап по строке лидерборда тура (`GET /weeks/{weekId}/review?login=`) намеренно показывает прогнозы выбранного игрока поимённо и по матчам (только оконченные) |
| POST | `/profile/betting-recommender` | Вкл/выкл рекомендатор `{ "enabled": true/false }` |
| POST | `/admin/betting-recommender/refresh` | **Только `ADMIN_CHAT_ID`**: форс-пересчёт DB+Understat/FotMob(+ESPN fallback) snapshot + SoccerSTATS enrich + рекомендаций (`?weekId=` опционально, иначе текущий тур) |
| GET | `/admin/data/tables` | **Admin**: список таблиц БД, доступных для правки |
| GET | `/admin/data/{tableId}/columns` | **Admin**: колонки таблицы (`information_schema`) |
| GET | `/admin/data/{tableId}/rows` | **Admin**: постраничный список строк (`limit`≤100, `q` — поиск по полю сортировки) |
| PUT | `/admin/data/{tableId}/row` | **Admin**: `{ values, primaryKey?, mode: create\|update }` (без silent upsert); типы колонок приводятся на сервере; create `match` — 409 при дубликате `id`; create `predict` — ровно одно из `match_id` / `cup_match_id` |
| DELETE | `/admin/data/{tableId}/row` | **Admin**: удаление по `{ primaryKey }`; admin API требует валидный `initData` (без dev-bypass) |

### Admin UI v2 (2026-11-05)

В `#admin-modal`: вкладки **Матчи · Кубки · Прогнозы · Сырые таблицы**. Generic CRUD — `AdminDataService` (вкладка «Сырые»). Визуально: `AdminMatchService` / `AdminCupMatchService` / `AdminPredictionService` / `AdminUserService` (списки для фильтров), `AdminGuard`, `AdminEspnSyncGuard` (409 пока ESPN-sync busy).

| GET | `/admin/matches?weekId=` | Карточки тура + `espnEditBlocked` |
| GET/PATCH | `/admin/matches/{publicId}` | Деталь, прогнозы; PATCH — auto-recalc при `ft` |
| GET/PATCH | `/admin/cup-matches/today`, `/admin/cup-matches/{publicId}` | Кубки сегодня |
| GET | `/admin/predictions?scope=week\|cups&weekId=&userId=` | Список прогнозов для вкладки «Прогнозы» |
| PUT/DELETE | `/admin/predictions` | Upsert/delete прогноза (XOR) |
| GET | `/admin/users` | Список пользователей (фильтр на вкладке «Прогнозы») |
| GET | `/admin/users/{userId}` | Drill-down API (UI необязателен) |

**Продуктовые решения:** (1) после успешного save матча в `ft` со счётом — **авто-пересчёт очков** в той же транзакции, если save разрешён; kickoff-only и не-`ft` — без recalc. (2) **Фазы 0–4 одним этапом:** матчи АПЛ, прогнозы, кубки, пользователи + raw tab. (3) **Без `manual_override`:** правки, которые ESPN-sync перезапишет, — **409** + предупреждение в UI (правило poll: матч ещё на scoreboard при live / глобальный `pst` / FT &lt; 2 ч).

**Backend (новое):** `AdminGuard`, доменные `/admin/matches`, `/admin/cup-matches`, `/admin/predictions`, `/admin/users`; patch матча — load row, только изменённые поля, `result` как в `DataInitService`, `finished_at` только при первом `ft`; kickoff — полное московское время, не строка карточки `dd.MM HH:mm`; не слать `status`, если админ его не менял (live `45'`/`ht`). Recalc — `PredictionService.updateByMatch` / `updateByCupMatch` (может **добавить** прогнозы пользователям без строки); отдельное редактирование одного прогноза — upsert через `PredictionDao`, без `updateByMatch`.

**Frontend:** четыре вкладки — **Матчи** и **Кубки** (только счёт/статус/kickoff), **Прогнозы** (список + редактор: логотипы, пользователь, сетка, новый/удалить), **Сырые**; общий `renderScoreGrid`; FT-save на матче — confirm; cup AET/pen — read-only.

| GET | `/weeks` | Список туров |
| GET | `/weeks/{weekId}/matches` | Матчи тура |
| GET | `/weeks/{weekId}/my-predictions` | Прогнозы пользователя |
| GET | `/weeks/{weekId}/review` | **Разбор тура**; опциональный `?login=` — только **оконченные** матчи указанного игрока за тур; `login=AI` — синтетический разбор по kickoff tip'ам (неизвестный логин — 404) |
| GET | `/match/{homeCode}/{awayCode}` | Матч + odds + canPredict |
| GET | `/match/.../insights` | Форма (`FormItem.home`) + новости + `injuries` (FPL/ESPN, kind без дат) + `homeLineup`/`awayLineup` (ESPN summary → fallback AF, если есть) + `recommendation` (+ `distribution`: матрица, 1/X/2, ОЗ, ТБ 0.5–3.5) |
| GET | `/match/.../live-details` | Live: составы, события, stats, цвета |
| GET | `/leaderboard?weekId=` | Общий / туровой зачёт (+ live provisional) |
| GET | `/standings` | Таблица АПЛ |
| GET | `/team/{teamCode}` | Профиль клуба: место в таблице, форма, seasonStats (recommender cache + ESPN), ESPN leaders (Г/А/сейвы), last/next матчи |
| GET | `/team/{teamCode}/matches` | Thin wrapper: только last/next (совместимость) |
| GET | `/h2h/{homeCode}/{awayCode}` | Личные встречи |
| GET | `/today` | Матчи сегодня |
| GET | `/logos/{teamId}.png` | Логотип клуба (публичный, кэш 30д; без Telegram auth) |
| GET | `/logos/r/{hash}.png` | Прокси логотипа по URL (кубки) |
| POST/DELETE | `/predictions` | Сохранить / удалить прогноз |
| POST | `/client-log` | Клиентские логи на сервер |

## Рекомендация для кубковых матчей (ESPN: коэффициенты + форма + личные встречи)

- `recommender/CupOddsModel`: якорь — букмекерский рынок из `summary` ESPN (`odds[0]`: moneyLine H/D/A, overUnder + prices). Американские коэффициенты → вероятности, маржа убирается, `MarketScoreMatrix.fit` даёт λ и общий тотал, который сохраняется.
- Форма (`lastFiveGames`, все турниры): голы за/против и число матчей каждой команды. Исключаются будущие даты, матчи с агрегатом ≠ счёту (двухматчевые пары) и с сериями пенальти. Если основная лига (`leagueAbbreviation`) команд различается или у команды меньше 3 матчей, форма не используется. ET в обычных матчах по полям ESPN не видно: это известное ограничение.
- Личные встречи (`seasonseries`, все сезоны, score в `competitors[].score`): только завершённые матчи до начала.
- Сдвиг: только доля голов между командами. Доля формы считается с shrink K=4 к средним 1.35 голов; вес формы 0.15, вес личных встреч 0.05 (Laplace). Суммарный тотал и 1X2 остаются рыночными (`calibrateTo1x2`). Поэтому на 2/1/1 очки сдвиг обычно слабо меняет счёт.
- Выбор счёта: максимум ожидаемых очков в `ScoringMode.CUP`. Без коэффициентов 1X2 тип не строится; без тотала берётся 2.6.
- Исключено, с причинами: `rosters` (пустые до матча, тип заморожен к старту), `standings` (пусто для кубков), `leaders` (игроки, на счёт не влияют), `gameInfo.venue`, `neutralSite`, `news` (уже в рынке либо не числовые).
- `service/event/CupMatchTipService.refreshUpcoming()` — из `CupMatchSyncService.syncTodayCups`: матчи, которые стартуют в ближайшие 3 дня. Троттлинг: обновление раз в 30 мин, за последний час до старта раз в 10 мин; после старта не обновляется (заморозка). Кэш summary в `ApiClient` живёт 8 с, поэтому троттлинг обязателен.
- Хранение: `cup_match_tip` (`tablesInit.sql`, `create table if not exists`) — тип, коэффициенты, входные данные формы и личных встреч, `updated_at`. `match_recommendation` не используется.
- Модалка команды: колонка «ИИ» для кубковых строк берётся из `cup_match_tip`, очки в `CUP`.
- Трек-рекорд кубков: `CupMatchTipService.cupTrackRecord()` по завершённым матчам (`cup_match.status='ft'`) с сохранённым типом; очки по правилам `CUP` от 90-минутного счёта; точный счёт = 2 очка. Эндпоинт `GET /api/miniapp/cups/tip-track-record` (`TipTrackRecord`). Считается только с момента деплоя.
- Модалка кубкового матча: блок «AI · рекомендация» загружается через `GET /api/miniapp/cups/match/{cupMatchId}/tip` (`CupTipResponse`, `available=false`, если типа нет) и показывается только при `bettingRecommenderEnabled`. Матрица и детали EPL-рекомендации для кубков не выводятся.
- Коэффициенты в модалке кубка (блок 1/X/2): `MatchItem.oddHome/oddDraw/oddAway` для кубковых матчей берутся из `cup_match_tip` (ESPN-коэффициенты на момент последнего обновления типа). Пока тип не построен, блок скрыт.
- Не сделано: тик в карточке списка кубков; трек-рекорд кубков в интерфейсе.
- Фикстура `src/test/resources/espn/cup-odds-new-eve.json` (NEW–EVE: коэффициенты, `lastFiveGames`, `seasonseries`, `header.competitors`) и `CupOddsModelTest`.

## Рекомендатор ставок (DB + Understat + FotMob + ESPN + SoccerSTATS + Poisson)
**Назначение:** опциональный per-user помощник — рекомендуемый счёт 0–5 с математическим объяснением в модалке прогноза.

**Пакет `zhigalin.predictions.recommender` + HTTP-клиент:**
- `ApiFootballStatsSnapshotService` (имя историческое) — снимок сезона из `match` (status=ft с `seasonStartDate`) + per-match xG: Understat→`fixture_xg` (primary, soft-fail если offline), дыры добивает FotMob (≤25 matchDetails/refresh); ESPN season xG/xGA только fallback, если покрытие < 50% матчей (тогда recent/xPts остаются null, источники не смешиваются на одной команде).
- `UnderstatClient` — GET `understat.com/league/EPL/{SEASON}`, парсинг `datesData`; soft-fail + детект maintenance («We will come back soon»); кэш 6ч/20мин. Primary, когда сайт снова онлайн.
- `UnderstatTeamNameMapper` — только точные title → коды.
- `FotMobClient` — GET `fotmob.com/api/data/leagues?id=47&season={SEASON}/{SEASON+1}` + `matchDetails?matchId=` для `expected_goals`; soft-fail; кэш списка 6ч (при дырах — 20 мин); ≤25 matchDetails/refresh. Fallback, пока Understat offline или не покрыл матч.
- `FotMobTeamNameMapper` — только точные title → коды (без `startsWith`).
- `FixtureXgDao` — upsert/lookup кэша xG (пишет только валидные home/away xG).
- `EspnLinescores` — HT из scoreboard/summary `linescores[0]`; `htPpg` / `winningAtHtPct` в snapshot только при `htSample ≥ 4`.
- `SoccerStatsScraperService` — scrape game-state + narrative метрик с soccerstats.com (first goal, scored first, lead/equalisers, favourite PPG, timing late goals, form last-8, HT/2H PPG; пауза ~0.9с; Cloudflare challenge → skip page). Out of scope для замены модели; enrich после снимка, ошибки не валят refresh.
- `SoccerStatsTeamNameMapper` — имена команд SoccerSTATS → коды `teams`; scrape FootyStats удалён (Cloudflare 403).
- `RecommenderStatsDao` — кэш в PostgreSQL; `replaceTeamStats` / `saveRecommendations` через JDBC `batchUpdate`.
- `PoissonScoreModel` — λ + коррекции матрицы счёта.
- `BettingRecommendationService` — refresh тура / lazy ensure / lookup по `match_id` (DB+Understat/FotMob snapshot → SoccerSTATS enrich → store); **single-flight** на `weekId`; refresh **не трогает** матчи с `kickoff_frozen_at`; `freezeAtKickoffIfNeeded` копирует `recommended_*` → `kickoff_*` один раз; HTTP ensure по-прежнему ждёт результат (не empty+async).
- `RecommenderWarmupOnStartup` — `@Async` на `ApplicationReady`: если у текущего тура нет recommendations — `ensureCurrentWeekRecommendations` в фоне.

**Источники снимка (основной слой):**
- FT из `match` — голы + HT (`ht_home`/`ht_away`) для агрегатов формы/BTTS/CS/FTS/OU/PPG/HT PPG / homeAdvantage из PPG
- Understat `datesData` (primary) → `fixture_xg`; иначе FotMob matchDetails `expected_goals` (join home+away + kickoff ±36ч); ESPN season xG — fallback при низком покрытии
- xG / xPts в снимок только при покрытии `xgSamples/mp ≥ 0.8` и `xgSamples ≥ 8`; иначе null (голы/BTTS/PPG остаются)
- xPts / actualPts / xPtsDelta — независимый Пуассон по xG матча (`MarketScoreMatrix.expectedPoints`), сумма только по матчам с xG; delta = actual − xPts
- Коэффициенты букмекеров — из уже существующего `OddsService`: 1X2 + match OU + team totals; Poisson мягко подтягивает λ к линиям тотала.
- SoccerSTATS game-state — отдельный enrich.

**Источники SoccerSTATS (доп. слой, без замены модели):**
- `firstgoal.asp` — OGS/OGC %, средняя минута первого гола
- `table.asp?tid=sc` — scored/conceded first % + PPG when first
- `table.asp?tid=t` — lead / level / trail durations %
- `table.asp?tid=x` / `tid=w` — equalisers scored / conceded %
- `fstats.asp` — PPG as favourite
- `timing.asp` — Overall 15-min Total: late (76–90) GF/GA share, 2H GF share, avg GF/GA minute (`ssLate*`, `ssSecondHalfGfSharePct`, `ssAvgGfMinute`/`ssAvgGaMinute`; не пишет в `ssAvgFirstGoalMin`)
- `formtable.asp` — Overall Last 8: PPG / GF/GA per match / opponents PPG (`ssForm8*`); только блок без Home/Away
- `halftime.asp` — Total 1H → `htPpg`/`winningAtHtPct` только если в снимке null; Total 2H → `ssSecondHalfPpg`
- (relative form `tid=re`, homeaway — не парсим; narrative-поля не в tip weights)

**Модель:**
- База: атака×оборона со **shrinkage** к среднему лиги (1 матч не обнуляет λ); если у команды ещё не было матчей на этом поле (home/away), сила = 1.0 — **не** подставляем голы с другого поля.
- **Market-path (есть 1X2), stats-first soft blend:** `MarketScoreMatrix.fit` → λ-blend **≤50%** статы (`STATS_SHAPE_WEIGHT`, thin режет) из formula + season/recent xG + xPts/SoccerSTATS nudges → Poisson → **Dixon–Coles ρ=−0.13** → × `scoreWeight`/`soccerStatsScoreWeight` → normalize = **model** матрица (мода + model 1X2 в `explanation_json.modelScore`) → soft target 1X2 = **60% model + 40% рынок** → `calibrateTo1x2` к soft target → **EV-tip для игры**. Shadow по-прежнему чистый рынок. H2H / homeAdvantage / totals-nudge на этой ветке не дублируются (тотал уже в `totalTarget` fit).
- **Recent xG:** в `ExtendedTeamMetrics` (`recentXgPerMatch` / `recentXgaPerMatch` / `recentXgSamples`) — последние 6 матчей с обеими сторонами xG; в λ только если season xG уже ready (`xgMetricsReady`) и samples ≥ 4; вес recent до 0.55 (scale при неполном окне). Не пишет в `xg_overall`.
- Без коэффициентов: прежнее смешивание stats + xG + market prior; nudges xPts/SoccerSTATS/H2H на λ.
- **H2H** из таблицы `h2h` (до 20 последних встреч): на no-odds ветке soft blend в λ и вес исходов в матрице; в explanation — общая серия и серия «дома у хозяина».
- Матрица Пуассона 0–5 с мягкими весами BTTS/CS/FTS/ничьи/Over-Under + SoccerSTATS (first-goal, lead, equalisers); при thin sample (≥0.55) form/season BTTS/CS/Over **отключаются**, иначе ранний сезон с 0% схлопывает все советы в 1:0. Нормализованная матрица + derived 1X2/BTTS/OU/topScores сохраняются в `explanation_json.distribution` и отдаются в insights (`MatchRecommendationResponse.distribution`).
- Floor λ ~0.7+, иначе при λ&lt;1 mode всегда 0:0.
- В explanation: rows/notes как раньше; плюс **`analysis`** — RU-шаблон (`RecommendationAnalysisWriter`) в стиле обзора BetBuilders (tip vs mostLikely, λ/1X2, xG/xPts, H2H, O2.5/BTTS), без LLM и без текста BB. Короткий `summary` для кнопки не меняется. Venue без матчей — «ещё не играли», а не overall под видом выезда.

**Когда пересчитывается:**
1. Автоматически в `DataInitService` после завершения всех матчей тура (`weekService.updateCurrent()` → `onCurrentWeekRollover`: `assignForNewCurrentWeek` + `refreshForWeek` следующего тура).
2. На старте приложения: `RecommenderWarmupOnStartup` (если кэш тура пуст).
3. Лениво: при включении toggle / первом insights, если для текущего тура ещё нет строк в `match_recommendation` (ждёт in-flight snapshot).
4. Вручную (admin): `POST /api/miniapp/admin/betting-recommender/refresh`.

**UI:**
- Ползунок **AI** в шапке справа (`#betting-recommender-toggle`).
- Для admin рядом — кнопка `#betting-recommender-refresh` (↻): `POST /admin/betting-recommender/refresh`, со спиннером и toast.
- В `#score-modal` компактная кнопка `#modal-recommendation-section`: один tip-счёт (EV) без подписей «Для игры»/«Модель»; tip через `GET /match/{home}/{away}/recommendation`. Список тура/`AI h:a` = game tip. `#ai-modal`: **Обзор** (`analysis` — шаблон `RecommendationAnalysisWriter` или Groq после rollover), heatmap, 1X2/BTTS/OU, топ-счета. DTO `model*` остаются в API, в плашке не показываются.
- После смены тура (`onCurrentWeekRollover` → `refreshForWeek`) один раз на `weekId` async `MatchNarrativeService` (только `ns`/`pst`/`tbd`): SoccerSTATS `matchlist/r{N}` + team snapshot/`extended` (+ `leaguepreviews` только как гейт наличия данных) → компактный line-протокол (`MatchNarrativeCompactEncoder`: `form=overall` для словесного впечатления + блок FACTS с venue xG/очки/голы как единственный источник цифр; без сезонных xPts и без PreviewLine в протоколе) → free Groq (`GROQ_API_KEY`, `GROQ_MODEL` default `qwen/qwen3.8-27b`; ровно 3 абзаца: лирика → форма с цифрами из FACTS → заключение со счётом TIP и при необходимости цифрами из FACTS; CJK — retry, затем strip иероглифов; 429 — backoff до ~4×70с; уже сохранённый groqAnalysis пропускается; пауза между матчами 2.5с) → `explanation_json.analysis` + `groqAnalysis=true`. Round из `weeks.name`, иначе id; tip-refresh Groq не вызывает; ручной повтор: `POST /api/miniapp/admin/match-narrative/generate?weekId=`; Groq-текст сохраняется при tip-refresh, если tip не сменился. Soft-fail (Cloudflare/429/нет ключа).
- На **«Профиль» → Мои прогнозы / Разбор тура** — **kickoff**-счёт `AI h:a` всем пользователям (поля `recommendedHome/Away` из `kickoff_*`).
- Картинка FT: `HtmlImageRenderer` RESULT (EPL + кубки с разными accent); первой строкой списка — **`AI`** с kickoff-счётом и очками (EPL 4/2/1/−1, кубки 2/1/1/0) из frozen tip; очки ИИ нигде не хранятся, считаются на лету `PredictionService.computePoints`; нет tip — строки нет. Строка `AI h:a` из hero удалена.
- Mini App кубки: цвета турниров на карточках; категория «Кубки» (карточки турниров, вся FT-история + матчи с сегодня и будущие); live-детали/составы/комментарии через ESPN summary по league slug; live Общий зачёт += provisional cup.
- Утреннее уведомление «Сегодняшние матчи» / `todaypub`: HTML-карточка (EPL + кубки); отправляется и если в день только кубки.
- Напоминание без прогноза: HTML `createReminderImage`; под матч-баннером — строка **`AI h:a`** с текущей рекомендацией (`recommendationForMatch`, до заморозки на kickoff), если она есть.
- Weekly results / «твой прогноз»: тоже `HtmlImageRenderer` (`createWeeklyImage`, `createYourPredictImage`). В сводке тура **`AI` — обычная строка рейтинга со своим местом** (`HtmlImageRenderer.weeklyRows` добавляет его в сортировку по очкам): сумма tip-очков по завершённым матчам тура (EPL-режим, без бонуса тура и без −1 за матч без tip). Telegram-график очков и JFreeChart удалены (не вызывались).

### Калибровка рекомендатора
Отчёт (read-only) на проде:

```bash
psql … -f deploy/recommender-calibration-report.sql
```

Считает exact / outcome / goal-diff / MAE / bias λ vs факт; разрезы по туру, форме совета (home/draw/away tip), доля ничьих и «низких» счетов; список misses и матчей без tip.

**Крутить по одной–двум константам** в `PoissonScoreModel` после ≥40–60 FT с tip (лучше по `kickoff_*`):

| Симптом в отчёте | Куда смотреть | Что менять |
|------------------|---------------|------------|
| `bias_total_goals_fact_minus_lambda` ≪ 0 (λ завышает тотал) | `clampLambda` floor 0.7; веса blend | чуть сильнее shrinkage `SHRINK_K`, или ↓ `statsWeight` / ↑ market при thin |
| bias ≫ 0 (λ занижает тотал) | то же | ↓ `SHRINK_K` или ↑ attack path / ослабить floor-эффект |
| `tip_draw_pct` ≪ `fact_draw_pct` | `scoreWeight` draws | усилить вес ничьих в матрице |
| слишком много 1:0 / 0:1 | CS/FTS в `scoreWeight` | ослабить clean-sheet / FTS boost (уже почти off при thinSample≥0.55) |
| outcome плохой при «толстой» форме | `statsWeight`/`marketWeight` | больше рынка или меньше stats |
| нет tip у матча | mapper кодов | имена из таблиц статов → коды `teams` (был баг City `MAC` vs `MCI`) |

Не калибровать на live `recommended_*` после kickoff — для пользователей важен freeze.

## Mini App: экраны и UX
**4 экрана (нижняя навигация):**
- **Главная** (`screen-stats`): live-карточка, зачёт (Общий / `N тур`), график очков по неделям (EPL + кубки в снимке недели), таблица АПЛ, версия miniapp; в шапке ползунок **AI** (рекомендатор).
- **Сегодня** (`screen-today`): матчи дня, счёт/старт, бейджи прогнозов.
- **Прогноз** (`screen-predict`): выбор тура → список матчей → модалка прогноза.
- **Профиль** (`screen-my`): hero как у клуба + статистика сезона (`GET /profile/stats`, `UserPredictionStatsService`); для admin (`profile.admin`) — **Админ · БД** (визуальные вкладки + «Сырые таблицы», см. Admin UI v2). Блок **По командам** — все клубы АПЛ в 2 колонки со средними очками (без «Заходит/Мимо»); **Привычки и тотал** (АПЛ и кубки) — тип ставки, ср. очки П1/X/П2, тотал прогноз/факт; кнопка **Мои прогнозы** → сетка туров / кубки / разбор как раньше.

**Модалки:**
- `#score-modal` — прогноз, odds 1/X/2, кнопка AI-рекомендации (если AI вкл.) → `#ai-modal`, кнопка «Удалить» под сеткой счёта, **стартовые составы** (если доступны) и **отсутствия** (имя + значок kind), H2H, форма, новости Sports.ru. Сохранение/удаление прогноза **не закрывает** модалку (обновляет выделение счёта и списки под ней).
- `#ai-modal` — Poisson-калькулятор style: λ, 1X2 + fair odds, BTTS/OU, heatmap взвешенной матрицы 0–5, топ-счета, «Почему так» (explanation rows/notes).
- `#live-modal` — только live: счёт, составы, мини-поле, лента событий (без odds/H2H/новостей).
- `#team-modal` — профиль клуба: hero (лого/имя/место·очки·ИВНП), форма WDL, **статистика сезона** (`#team-stats-section`: группы атака/xG+Δголы/надёжность/дом·выезд/HT/стиль; тап по метке — overlay-подсказка без сдвига сетки; данные из кэша рекомендатора + ESPN: xG/xGA, Г/М, ОЗ, СМ, ТБ2.5, PPG, HT, владение, удары, сухие), лидеры ESPN roster (`EspnTeamRosterService`, TTL 6ч), последние/ближайшие матчи (разный UI: счёт+форма vs время kickoff). Открытие: строка таблицы АПЛ; лого/код в `#score-modal` и `#live-modal`.
- `#h2h-modal`, `#player-modal` — карточка игрока по тапу на расстановке.

**Файлы:** `static/miniapp/js/app.js`, `index.html`, `css/app.css`.

**Визуальный стиль:** architect-вайб (сетка/aurora, Manrope + Unbounded) с фиолетовым акцентом АПЛ (`#b08cff`). Светлая/тёмная палитра следует `Telegram.WebApp.colorScheme` (событие `themeChanged`); без ручного переключателя. Chrome Telegram синхронизируется с текущей схемой.

### Общее поведение
- Списки матчей (тур/сегодня/мои/клавиатуры бота): порядок kickoff → `publicId` (без приоритета live/predicted).
- «Сегодня»: текущий счёт / время старта, таймер до `kickoff+5м`.
- MiniApp списки: bulk-load прогнозов пользователя (`predictionsByMatchForUser` / weekly map), без N+1 per match.
- `GET /team/{code}`: профиль (standings snapshot + form + ESPN leaders + last/next). `GET /team/{code}/matches`: last/next 5 через SQL LIMIT (`findLastFinishedByTeamId` / `findNextByTeamId`).
- H2H: лимит `HeadToHeadService.H2H_LIMIT = 7` (и Telegram, и miniapp).
- **Polling:** 10с при live/pre-start на «Сегодня» и в live-модалке; 60с в idle; кэш leaderboard/chart/standings ~45с; в poll leaderboard обновляется только при live или смене счёта; на главной при live также обновляется таблица АПЛ.
- Таблица АПЛ (`GET /standings`): места/очки с учётом live-счёта; `placeDelta` относительно finished-only таблицы; у live-команд — `liveScore` (голы **своей** команды первыми) + `liveResult` (W/D/L) → стрелка места и цветной score-pill (как в 365Scores).
- overlay-уведомления о голах; offline-баннер при ошибках сети/API.
- `Cache-Control: no-store, must-revalidate` для `/miniapp/**` (фикс залипания WebView).
- header показывает сезон/тур (`profile.weekLabel`); справа — toggle рекомендатора.
- для admin в `ver.` рядом может быть `dnsHint` (`DeploymentInfoService`, публичный DNS lookup hostname → IP).
- `Crowd Meter` удален из UI; backend-эндпоинт остаётся.
- `Live Points Race` удалён; live-динамика встроена в зачёт (`provisionalPoints/liveDelta/liveActive`). `liveActive` = есть live EPL в текущем туре или live-кубок (не только ненулевая дельта). Очки тура в live — сырые; пол только в общем зачёте.
- live-подсчёт очков в leaderboard учитывает `-1` и пользователей без прогноза на live/finished матчах (provisional через один `findAllByWeekId`, не N×`getByMatchPublicId`).
- В режиме «Очки за N тур» тап по строке игрока открывает модалку `#week-review-modal` с его прогнозами и результатами **только по оконченным матчам** тура (`GET /weeks/{weekId}/review?login=`, серверный фильтр `finishedOnly`). Строка **AI тоже кликабельна**: синтетический разбор строит `aiWeekReview` — прогноз = kickoff tip, очки по EPL-режиму. В общем зачёте строки не кликабельны.
- **Строка AI в leaderboard** (`Общий зачёт` и `Очки за тур`): `AiPointsService` — общий зачёт = floored сумма tip-очков по FT EPL (текущий сезон) + FT кубкам в хронологии событий, неделя = сырая сумма FT EPL тура; в live прибавляется `liveWeekPoints` + `liveCupPoints` (tip против текущего счёта). `LeaderboardEntry.ai=true`, места общие с игроками; визуально AI — обычная строка пользователя, без отдельного выделения. Матчи без frozen tip не дают очков; если tip'ов нет вовсе — строки AI нет (не 0). Логин `AI` — служебный: при совпадении с реальным логином строка не выводится. EPL-часть сезонная, кубковая — по всей таблице `cup_match` (как у пользователей в общем зачёте).
- график очков по неделям: авто-шкала Y по данным; основные подписи + промежуточные линии без подписей; кубковые FT входят в снимок активной EPL-недели (`FlooredPointsService.flooredCumulativeByWeek`).
- карточки АПЛ: ярко-фиолетовый без прогноза / тусклый фиолетовый с прогнозом (кубки — свои цвета турниров).
- Backend `canPredict`: до `kickoff + 5 минут`; закрытые статусы `ft/aet/pen/canc/abd/awrd/wo` — нельзя.

### Версия miniapp
- В `index.html`: `<div class="miniapp-version">ver. @git.commit.id.abbrev@</div>`.
- Maven `git-commit-id-maven-plugin` подставляет **git short hash** (7 символов) при `mvn package` в HTML и `?v=` для CSS/JS; также пишет `git.properties` в jar (для `StartupNotifier` / `GitProperties`).
- После deploy проверяй подпись `ver. …` на главном экране — она должна совпадать с коммитом сборки и с commit в Telegram startup-алерте.

### Коэффициенты (odds)
- `OddsService.ensureFresh(...)` — ESPN scoreboard через `EspnScoreboardClient` **по датам kickoff матчей** (не только «сегодня»), TTL 60с.
- `DataInitService` на каждом цикле дергает `ensureFresh` для `ns`/`pst` текущего тура — линии появляются ASAP, как только ESPN публикует.
- Odds сохраняются в БД (`match.odd_home/draw/away`, `odd_over_under`, `odd_home_total` / `odd_away_total`) для miniapp, разбора тура и Poisson.
- Индивидуальный тотал команды: ESPN DraftKings propBets `Team Total Goals` (основная линия — самая «ровная» пара котировок, обычно 1.5).
- В модалке прогноза показываются 1X2 из API матча.

### Разбор тура («Профиль» → Мои прогнозы)
- `GET /weeks/{weekId}/review` → список матчей: факт, прогноз, очки, kickoff AI-счёт (`recommendedHome/Away`); заголовок «Разбор тура · N очк.».
- Очки суммируются по всем матчам тура (включая `-1`), логика как в leaderboard.

### Live-блок на главной и pre-start
- Показывает live-матчи и «скоро стартующие» за ~10 минут до kickoff (`LIVE_PRESTART_WINDOW_SECONDS`).
- `/today` отдаёт матчи сегодняшнего дня **плюс все live-матчи независимо от даты старта** (`MatchDao.findAllTodayOrLiveMatches` / `CupMatchDao.findAllByDateOrOnline`): ночные матчи не пропадают из live-блока и списка «Сегодня» в 00:00, пока идут.
- API отдаёт `kickoffSecondsLeft` (секунды до свистка); pre-live держится при `sec <= 0`, пока статус `ns` (фикс пропадания блока сразу после kickoff).
- Если матч ещё не live — клик ведёт в `#score-modal`; если live — в `#live-modal`.
- В pre-start период polling «Сегодня» ускорен до 10с.

### Live-модалка: составы
- Свернутый спойлер «Составы команд» (по умолчанию закрыт).
- Переключатель HOME/AWAY с подписью схемы (`NEW · 4-2-3-1`).
- Единый блок `.formation-lineup`: **расстановка** + разделитель + **запасные** (центрированный текстовый список, без клика).
- Данные из ESPN `summary.rosters`: `formation`, `formationPlace`, `jerseyImages`, stats, `subbedOut`/`subbedIn`, связи `subbedOutFor`/`subbedInFor` → `subPartnerId/Name`.
- Lineups: ESPN summary/formation only (AF fallback убран в Phase 1).
- Расстановка по Opta `formationPlace` (словарь схем 4-2-3-1, 4-3-3, …; fallback на 4-2-3-1 при неизвестной схеме).
- **Форма игрока:** картинка ESPN `jerseyImages` (не цветной прямоугольник); при отсутствии — номер на фоне цвета команды; URL с `width/height=128` (stitcher thumb вместо 1440px).
- **Замены на поле:** вышедший запасной занимает позицию `formationPlace` заменённого; зелёная обводка формы; иконка ↕ справа сверху (без фонового бейджа).
- Бейджи событий на поле: голы, ассисты, карточки (слева сверху).
- Тап по игроку основного состава → `#player-modal` (форма без двоения: при `jerseyImage` номер/рамка не рисуются поверх картинки; stats из ESPN).
- Запасные в списке: `23 Murphy · RB` (без `#`, позиция `SUB` скрыта).

### Live-модалка: мини-поле и события
- Постоянное мини-поле (горизонтальное, 105:68, SVG IFAB + полосы травы) над лентой событий.
- События из ESPN `commentary` (сортировка по period/time/sequence, свежие сверху); RU-перевод из `live_event_ru_translation.json`.
- Маркер на поле: последнее событие с координатами; тап по событию в ленте — просмотр выбранного; при **новом** событии в ленте авто-переключение на него.
- На `HT` авто-маркер скрывается; выбранное событие из ленты можно показать вручную.
- Траектории: гол — сплошная; створ/мимо/блок — пунктир; offside — пунктир player→линия; X зеркалится во 2-м тайме для away (`period`); Y не трогаем.
- Тап по полю → overlay live-статистики (`matchStats` из ESPN boxscore: владение, удары, фолы, …).
- Превью геометрии/пример: `docs/live-pitch-preview.svg`.
- Live-модалка polling `/live-details` каждые 10с.

### Прочее
- `ApiClient.fetchEspnSummary(espnId)` — in-memory TTL **8с**; используют lineups/goals/miniapp live-details; ошибки не кэшируются.
- `ApiClient.getLineups(matchPublicId)` — in-memory кэш до завершения матча; очистка в `DataInitService` и `NotificationService.sendFullTime`.
- Remind-уведомления: ESPN rosters (`starter=true`); AF fallback убран (Phase 1).
- Новости в miniapp: Sports.ru RSS по тегам команд (`MiniAppService.loadMatchNews`, кэш ~120с); бот `/news` — `DataInitService.newsInit` с отдельным TTL.

## Генерация изображений уведомлений
- Telegram-карточки: `HtmlImageRenderer` (HTML/CSS → PNG через Playwright/Chrome); accent по competition, без `team_colors.json`.
- **Live goal GIF:** `GoalEventGifRenderer` (AWT, 400×400, ~3.5с) — фон `notification-cards/goal-anim-bg.png`, логотипы через `TeamLogoCacheService` + ESPN fallback; `GifSequenceWriter` (полные кадры) + **`gifsicle -O0`**. Первый гол — `sendAnimation`, следующие — `editMessageMedia` (`bot.urlEditMessageMedia`). На FT — `removeLiveScoreNoise` (delete live message). Превью: `./mvnw -Dtest=GoalEventGifPreviewTest test`. Выкл.: `NOTIFICATION_GOAL_GIF_ENABLED=false`.
- Miniapp live-питч: цвета формы из ESPN `rosters[].uniform.color` (`TeamFormationItem.kitColor`), fallback `#ffffff` / `#c0c0c0`.
- **Логотипы клубов АПЛ:** miniapp отдаёт same-origin `/api/miniapp/logos/{teamId}.png` (`TeamLogoCacheService`: classpath/disk → `by-code` → ESPN, память + диск, warmup на старте; `Cache-Control: public, max-age=30d, immutable`). Кубки без EPL `team_id` — `/api/miniapp/logos/r/{hash}.png`. HTML-карточки / goal mp4 (`CardLogos`): `{id}` → `by-code/{CODE}` → ESPN data URI (TTL на fail) → monogram SVG. Navigate: `domcontentloaded`.
- Масштабирование логотипов с сохранением пропорций (padding).
- Логотипы сезона 2026: `57.png` (IPS), `64.png` (HUL), `1346.png` (COV) + полный набор в `static/img/teams/by-code/`.

## Обязательная актуализация файла
- Любое изменение архитектуры, конфигов, env, запусков, деплоя, эндпоинтов, интеграций или новых файлов должно сопровождаться обновлением `PROJECT_CONTEXT.md`.
- Если агент меняет код и не обновил этот файл при контекстно значимом изменении — задача считается выполненной не полностью.
- После deploy с изменениями miniapp: проверь, что на главном экране отображается актуальный `ver. <git-hash>`.
- Не добавлять в этот файл секреты и инфраструктурные идентификаторы (IP, домены, порты WAN SSH, логины, пароли, токены).
- Скриншоты Mini App без БД и Telegram: `NODE_PATH=$(npm root -g) [THEME=light] node scripts/miniapp-shots/shoot.js <outDir> [chromium]` — статика + мок `/api/miniapp/*` (данные в самом скрипте). Примеры: `docs/miniapp-previews/`.
  Харнесс покрывает 4 главных экрана, модалки матча (EPL/кубок), live-поле, команду, тур и кубки + проверку XSS на «вредных» данных.
- **Логотипы (Mini App/карточки/гол):** `TeamLogoCacheService` — память → диск (`PREDICTIONS_LOGOS_CACHE_DIR`, в проде volume `./logo-cache`) → bundled `{id}.png` / `by-code/{CODE}.png` → ESPN. Сезонный bundle: `scripts/fetch-team-logos.sh` — FotMob первым, если в скрипте задан fotmob id (IPS `9902`, HUL `8667`), иначе ESPN; одинаковые байты у двух кодов — fail без перезаписи. Неудачная загрузка в рантайме повторяется через 10 мин; warn в `server` лог. `CardLogos` для карточек/goal-scene — тот же порядок + monogram. После замены bundled PNG на деплое удалить `t-{id}.bin` в logo-cache (диск старше classpath). `TeamLogoCacheWarmup` грузит EPL-клубы и логотипы ближайших кубковых матчей на старте и раз в час. Браузер: `preloadLogos` + `Cache-Control: immutable, 30 дней`.
- **Mini App JS:** `js/app.js` держит состояние и DOM-код экранов; чистые функции вынесены в `js/util.js` (статусы, форматирование, соревнования) и `js/pitch.js` (формации, события live-поля) через `window.MiniApp`. Порядок скриптов в `index.html`: live-event-ru → util → pitch → app. Тесты: `make test-js` (`node --test`, `src/test/js/`). Регрессия вида — `scripts/miniapp-shots/shoot.js` (до/после попиксельно).
- **Стили карточек:** по умолчанию `broadcast` (ТВ-плашка: градиентная полоса тёмный→цвет соревнования→тёмный, жёсткие края); также `classic` (прежний мягкий вид), `paper` (светлая «программка») и `pitch` (газон, мел, золото). Переключение на лету — админская команда бота `/cardstyle` (без аргумента показывает текущий и список, `/cardstyle classic` меняет); выбор хранится в таблице `app_setting` (`CardStyleSettings` + `JdbcSettingsStore`) и переживает рестарт. `notification.cards.style` — только начальное значение (если в БД ещё ничего нет). Правила — `notification-cards/styles.css`, атрибут `data-style` на `.card`. Превью всех стилей: `HtmlCardPreviewTest` → `target/preview-cards/<style>/`, примеры в `docs/card-previews/styles/`.
- **Карточка «Сегодня»:** каждая секция красится в цвет своего соревнования (`TodaySection.accent` → `data-accent` на секции; цветовые токены работают на любом элементе). Плотность подбирается по числу секций и матчей (`CardHtml.todayDensity`: roomy / `density-compact` / `density-tight`), чтобы день с кубками помещался в 1080 px.
- **Модалка рекомендатора (Mini App):** hero со счётом, шансом очков и полосой 4 исходов (+4/+2/+1/−1); «Почему так» (`RecommendationInsight`): (1) рынок/1X2; при наличии venue-статы — отдельно хозяева дома и гости в гостях (xG/очки/голы); затем как раньше SoccerSTATS-контраст ≥12 п.п. или ожидаемые голы + mode-vs-pick EV / самый вероятный счёт (итого 3–5 пунктов); матрица счетов с переключателем (по умолчанию «очки в среднем», второй режим — шанс счёта), выделена только рекомендация, разбор по тапу на ячейку; в hero — свежесть (`computedAtMs` / `frozenAtMs`) и `track` сезона. Поле `insight` в `MatchRecommendationResponse` (без матрицы — null).
- **Страница команды (team-modal):** `GET /team/{code}` → `TeamSeasonStats` включает SoccerSTATS game-state (`scoredFirstPct`, `leadPct`, `trailPct`, `equaliser*`, `avgFirstGoalMin`) в группу «Игровой сценарий»; данные из уже сохранённого `recommender_team_stats.extended_json`, без отдельного scrape team-page.
- **Режим тени рекомендатора:** при наличии коэффициентов в `match_recommendation.shadow_home/away` пишется чисто рыночный тип (без статистики/xG). Сравнение с итоговым типом по очкам: `psql -f deploy/shadow-report.sql` (diff ± stderr; значимо при |diff| > 2·stderr, нужно сотни матчей).
- **Анимации Mini App (CSS-раздел «Motion» в `css/app.css`, токен `--ease`):** вкладка — `.screen.entering` (JS `playEntrance`, не на фоновых обновлениях); открытие тура в «Прогнозах» и «Разборе тура» — `.list.entering` (флаг `animate` в `loadPredictMatches` / `loadWeekReview`, поллинг его не передаёт); профиль — каскад секций и заполнение полос качества (`#profile-home.entering`); график очков (canvas) — прорисовка линий от первого тура к последнему, 900 мс linear, один раз за загрузку страницы, перерисовка во время анимации продолжает её (`state.chartRevealStart`); закрытие любой модалки — `hideModal()` (класс `.hidden` ставится сразу, чтобы проверки состояния не врали, `.closing` 200 мс держит её видимой для ухода вниз; модалки закрывать только через `hideModal`); тост — выезд снизу через класс `.visible`; после сохранения прогноза при закрытии модалки счёт на карточке (`data-match-key`) коротко «встаёт на место» (`.score-saved`); всё гасится `prefers-reduced-motion`.
- **Анимация гола:** `GoalSceneVideoRenderer` проигрывает HTML-сцену `notification-cards/goal-scene.html` (broadcast: карточка счёта, «GOAL/NO GOAL», подписи команд; без времени матча в верхней строке) покадрово в Chromium (`setup(config)` + `seek(t)` по секундам, 25 fps, 480×480, длительность 9 с с удержанием финального кадра) и кодирует H.264 через ffmpeg → mp4 уходит как animation в общий чат (и правится тем же сообщением при новом голе). Внешние процессы через `ProcessLaunch`; **до первого spawn** нужен `jdk.lang.Process.launchMechanism=FORK` (`PredictionsApplication.main` + `-D` в `deploy/predicts.service` / `JDK_JAVA_OPTIONS` в `predicts.env`) — иначе OpenJDK на Ubuntu после Playwright падает на `ffmpeg` (`Failed to exec spawn helper`) и уходит в Java-GIF. Логотип забившей команды в фоне карточки (только гол) получает случайную анимацию на каждый рендер из `GoalSceneVideoRenderer.LOGO_MOTIONS` (settle, float, breathe, tilt, pendulum, shimmer, drift-in-out), передаётся в config как `logoMotion`; таблица цветов/рисунков команд (`TEAMS`) зашита в `goal-scene.html` и является единственным источником для сцены; Remotion-проект из scratchpad в репозиторий не входит и в прод не используется. Если нет ffmpeg/Chromium или рендер упал — запасной Java-GIF `GoalEventGifRenderer`. Выключить видео: `notification.goal-gif.video-enabled=false`. Прототип/превью: `scripts/goal-anim-preview/`.
