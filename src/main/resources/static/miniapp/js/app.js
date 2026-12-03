(function () {
    const {
        CACHE_TTL_MS,
        CHART_COLORS,
        FINISHED_STATUSES,
        FORMATION_PLACE_ROWS,
        LIVE_MODAL_POLL_MS,
        LIVE_PRESTART_WINDOW_SECONDS,
        MUTATION_RETRY_DELAYS_MS,
        NOT_STARTED_STATUSES,
        PITCH_NAME_PARTICLE,
        PITCH_NON_PLAYER_TOKEN,
        PLAYER_STAT_LABELS_RU,
        PLAYER_STAT_PRIORITY,
        TODAY_POLL_IDLE_MS,
        TODAY_POLL_LIVE_MS,
        allFormationPlayers,
        buildFormationRows,
        clamp,
        competitionBadgeHtml,
        competitionCssKey,
        competitionShort,
        countFormationSlots,
        detectGoalHighlightTeam,
        escapeHtml,
        fairOdds,
        fallbackFormationFromLineup,
        fallbackFormationRows,
        findLatestPitchEvent,
        flipPitchPercent,
        fmtStatNum,
        fmtStatPct,
        formDotClassByOutcome,
        formDotClassByScores,
        formatBenchLabel,
        formationJerseyNumber,
        formationPlaceSlots,
        formationPlayerLabel,
        formationPlayersById,
        hasLiveOrSoonMatches,
        hasSecondHalfActivity,
        hexToRgba,
        inferFormationKey,
        injuryKindMeta,
        isBlockedShotType,
        isFinishedStatus,
        isLiveModuleMatch,
        isLiveNowMatch,
        isMatchHalftimeBreak,
        isNotStartedStatus,
        isOffsideEventType,
        isOnTargetShotType,
        isPreLiveSoonMatch,
        isRetryableStatus,
        isShotEventType,
        kickoffDateLabel,
        kickoffSecondsLeft,
        kickoffTimeLabel,
        liveEventIcon,
        livePitchEventKey,
        mapEventToPitchCoords,
        marketChipHtml,
        matchScoreLabel,
        matchStatusBadge,
        niceChartStep,
        normalizeKitColor,
        jerseyTextColor,
        jerseySvg,
        normalizeOutcome,
        normalizeStatus,
        parseKickoffLabel,
        parseLiveEventMinute,
        parsePercentWidth,
        pctLabel,
        pitchOffsidePlayerFromText,
        pitchPlayerLabel,
        resolveEventPeriod,
        resolveEventTeamSide,
        resolveGoalLineX,
        resolveOffsidePoints,
        resolvePitchSlot,
        resolveShotPoints,
        rowsFromPlaceMap,
        shortPlayerName,
        shotTrajectoryStyle,
        shouldFlipPitchY,
        shouldMirrorPitchX,
        sortMatchesByKickoff,
        surnameFromPlayerName,
        todayGroupKey,
        todayGroupLabel,
        todayScoreLabel,
        todayStatusBadge
    } = window.MiniApp;
    const hasTelegramWebApp = !!(window.Telegram && window.Telegram.WebApp);
    const tg = hasTelegramWebApp ? window.Telegram.WebApp : {
        initData: '',
        initDataUnsafe: {},
        themeParams: {},
        ready() {},
        expand() {},
        BackButton: {
            show() {},
            hide() {},
            onClick() {}
        },
        HapticFeedback: {
            impactOccurred() {},
            notificationOccurred() {}
        }
    };
    const isLocalDev = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (tg.initData) {
        try {
            tg.ready();
            tg.expand();
        } catch (_) {
            // no-op
        }
    }

    function resolveTelegramScheme() {
        if (tg.colorScheme === 'light' || tg.colorScheme === 'dark') {
            return tg.colorScheme;
        }
        try {
            return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        } catch (_) {
            return 'dark';
        }
    }

    function syncTelegramChrome(scheme) {
        const header = scheme === 'light' ? '#ece8fd' : '#0b0910';
        const bar = scheme === 'light' ? '#ffffff' : '#14111a';
        try {
            if (typeof tg.setHeaderColor === 'function') tg.setHeaderColor(header);
            if (typeof tg.setBackgroundColor === 'function') tg.setBackgroundColor(header);
            if (typeof tg.setBottomBarColor === 'function') tg.setBottomBarColor(bar);
        } catch (_) { /* older clients */ }
    }

    function applyThemeFromTelegram(options = {}) {
        const scheme = resolveTelegramScheme();
        const root = document.documentElement;
        if (!options.instant) {
            root.setAttribute('data-switching', '');
        }
        root.setAttribute('data-theme', scheme);
        syncTelegramChrome(scheme);
        if (!options.instant) {
            requestAnimationFrame(() => {
                root.removeAttribute('data-switching');
            });
        }
        if (state.chartLoaded && state.chartData) {
            drawPointsChart(state.chartData);
        }
        return scheme;
    }

    function initThemeControls() {
        applyThemeFromTelegram({ instant: true });
        try {
            if (typeof tg.onEvent === 'function') {
                tg.onEvent('themeChanged', () => applyThemeFromTelegram({ instant: true }));
            }
        } catch (_) { /* no-op */ }
    }

    function cssVar(name, fallback) {
        try {
            const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            return value || fallback;
        } catch (_) {
            return fallback;
        }
    }

    const state = {
        profile: null,
        currentWeekId: null,
        selectedMatch: null,
        selectedTeamCode: null,
        teamModalOpened: false,
        h2hModalOpened: false,
        predictWeekOpened: false,
        predictCupsOpened: false,
        predictCupCompetition: null,
        myWeekOpened: false,
        myCupsOpened: false,
        myCupCompetition: null,
        myPredictionsNavOpened: false,
        profileStatsLoaded: false,
        adminPanelOpened: false,
        admin: {
            tables: [],
            tableId: 'match',
            columns: [],
            rows: [],
            total: 0,
            limit: 50,
            offset: 0,
            query: '',
            editPk: null,
            editOriginal: null,
            editTableId: null,
            isNew: false,
            busy: false,
            tableLoading: false,
            columnLoadToken: 0,
            rowLoadToken: 0,
            visual: {
                tab: 'matches',
                weekId: null,
                selectedPublicId: null,
                isCup: false,
                editHome: null,
                editAway: null,
                originalStatus: '',
                originalKickoff: '',
                originalHome: null,
                originalAway: null,
                statusDraft: null,
                detail: null,
                usersCache: null,
                predEdit: null,
                predScope: 'week',
                predWeekId: null,
                predRows: []
            }
        },
        leaderboardMode: '',
        weekReviewModalOpened: false,
        chartLoaded: false,
        chartData: null,
        chartActiveLogin: null,
        chartNodes: [],
        chartRevealed: false,
        chartRevealStart: null,
        chartAnimId: null,
        todayLoaded: false,
        todayHasLive: false,
        todaySnapshotInitialized: false,
        todayScoresByMatchId: {},
        scoreNotificationsQueue: [],
        activeScoreNotificationId: null,
        todayPollingTimerId: null,
        liveModalPollingTimerId: null,
        livePitchStatsOpened: false,
        lastLiveEvents: [],
        livePitchHomeColor: '#ffffff',
        livePitchAwayColor: '#ffffff',
        selectedPitchEventKey: null,
        lastSeenLatestPitchEventKey: null,
        homeFormation: null,
        awayFormation: null,
        formationSide: 'home',
        liveEventRuCompiled: null,
        apiCache: {},
        recommendationDetailsOpen: false,
        aiModalOpened: false,
        aiMode: 'points',
        aiCell: null,
        currentRecommendation: null
    };

    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    function reportClientLog(level, event, details) {
        try {
            const payload = JSON.stringify({
                level: level || 'INFO',
                event: event || 'event',
                details: details || '-',
                href: location.href,
                userAgent: navigator.userAgent || '-'
            });
            if (navigator.sendBeacon) {
                const blob = new Blob([payload], { type: 'application/json' });
                navigator.sendBeacon('/api/miniapp/client-log', blob);
                return;
            }
            fetch('/api/miniapp/client-log', {
                method: 'POST',
                keepalive: true,
                headers: {
                    'Content-Type': 'application/json',
                    'X-Telegram-Init-Data': tg.initData || ''
                },
                body: payload
            }).catch(() => {});
        } catch (_) {
            // no-op
        }
    }

    window.addEventListener('error', (e) => {
        const message = e && e.message ? e.message : 'unknown';
        const file = e && e.filename ? e.filename : '-';
        const line = e && Number.isFinite(e.lineno) ? e.lineno : '-';
        const col = e && Number.isFinite(e.colno) ? e.colno : '-';
        const stack = e && e.error && e.error.stack ? e.error.stack : '-';
        reportClientLog('ERROR', 'window.error',
            message + ' @' + file + ':' + line + ':' + col + ' stack=' + stack);
    });
    window.addEventListener('unhandledrejection', (e) => {
        const reason = e && e.reason ? (e.reason.message || String(e.reason)) : 'unknown';
        const stack = e && e.reason && e.reason.stack ? e.reason.stack : '-';
        reportClientLog('ERROR', 'window.unhandledrejection', reason + ' stack=' + stack);
    });

    function headers() {
        return {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-Telegram-Init-Data': tg.initData || ''
        };
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    class ApiError extends Error {
        constructor(message, status, data) {
            super(message);
            this.name = 'ApiError';
            this.status = status;
            this.data = data;
        }
    }

    async function api(path, options = {}) {
        try {
            const res = await fetch('/api/miniapp' + path, {
                ...options,
                headers: { ...headers(), ...(options.headers || {}) }
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setOfflineBanner(true, data.message || ('Ошибка ' + res.status));
                reportClientLog('ERROR', 'api.error',
                    path + ' status=' + res.status + ' message=' + (data.message || 'n/a'));
                throw new ApiError(data.message || 'Ошибка запроса', res.status, data);
            }
            setOfflineBanner(false);
            return data;
        } catch (e) {
            if (!(e instanceof ApiError)) {
                setOfflineBanner(true, 'Нет связи с сервером');
                reportClientLog('ERROR', 'api.network',
                    path + ' message=' + (e && e.message ? e.message : 'network')
                    + ' online=' + navigator.onLine);
            }
            throw e;
        }
    }

    function setOfflineBanner(show, text) {
        const el = $('#offline-banner');
        if (!el) return;
        if (show) {
            el.textContent = text || 'Нет связи';
            el.classList.remove('hidden');
        } else {
            el.classList.add('hidden');
        }
    }

    function cacheGet(key) {
        const hit = state.apiCache[key];
        if (!hit) return null;
        if (Date.now() - hit.at > CACHE_TTL_MS) {
            delete state.apiCache[key];
            return null;
        }
        return hit.data;
    }

    function cacheSet(key, data) {
        state.apiCache[key] = { at: Date.now(), data };
    }

    function cacheDrop(key) {
        delete state.apiCache[key];
    }

    function preloadLogos(items) {
        const urls = new Set();
        (items || []).forEach((item) => {
            if (!item) return;
            if (item.homeLogo) urls.add(item.homeLogo);
            if (item.awayLogo) urls.add(item.awayLogo);
            if (item.logo) urls.add(item.logo);
        });
        urls.forEach((src) => {
            if (!src || src.indexOf('/api/miniapp/logos/') !== 0) return;
            const img = new Image();
            img.decoding = 'async';
            img.src = src;
        });
    }

    function setLogoSrc(img, src) {
        if (!img) return;
        if (!src) {
            img.removeAttribute('src');
            img.style.visibility = 'hidden';
            return;
        }
        let tries = 0;
        img.style.visibility = 'visible';
        img.onerror = () => {
            if (tries++ < 2) {
                setTimeout(() => { img.src = src; }, 250 * tries);
            } else {
                img.style.visibility = 'hidden';
            }
        };
        img.src = src;
    }

    async function apiCached(path) {
        const cached = cacheGet(path);
        if (cached) return cached;
        const data = await api(path);
        cacheSet(path, data);
        return data;
    }

    async function apiWithRetry(path, options = {}, config = {}) {
        const delays = config.delays || MUTATION_RETRY_DELAYS_MS;
        const maxAttempts = config.retries ?? delays.length;
        let lastError = null;

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (attempt > 0) {
                await sleep(delays[attempt] ?? delays[delays.length - 1]);
            }
            try {
                const res = await fetch('/api/miniapp' + path, {
                    ...options,
                    headers: { ...headers(), ...(options.headers || {}) }
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    return data;
                }
                const err = new ApiError(data.message || 'Ошибка запроса', res.status, data);
                if (!isRetryableStatus(res.status) || attempt === maxAttempts - 1) {
                    throw err;
                }
                lastError = err;
            } catch (e) {
                if (e instanceof ApiError) {
                    reportClientLog('ERROR', 'apiWithRetry.apiError', path + ' status=' + e.status + ' message=' + (e.message || 'n/a'));
                    throw e;
                }
                lastError = e;
                if (attempt === maxAttempts - 1) {
                    reportClientLog('ERROR', 'apiWithRetry.network', path + ' message=' + (e && e.message ? e.message : 'network'));
                    throw new ApiError(
                        'Нет связи с сервером. Проверьте интернет и попробуйте снова.',
                        0,
                        null
                    );
                }
            }
        }
        throw lastError || new ApiError('Ошибка запроса', 0, null);
    }

    async function verifyPredictionSaved(match, homeScore, awayScore) {
        try {
            if (match.cup || match.cupMatchId) {
                const data = await api('/today');
                const item = (data.matches || []).find(m =>
                    m.cup && Number(m.cupMatchId || m.publicId) === Number(match.cupMatchId || match.publicId)
                );
                return !!(item && item.hasPrediction
                    && item.predictHome === homeScore
                    && item.predictAway === awayScore);
            }
            const item = await api('/match/' + encodeURIComponent(match.homeCode) + '/' + encodeURIComponent(match.awayCode));
            return item.hasPrediction
                && item.predictHome === homeScore
                && item.predictAway === awayScore;
        } catch {
            return false;
        }
    }

    function setScoreButtonsDisabled(disabled) {
        $$('#score-modal .score-btn').forEach((btn) => {
            btn.disabled = disabled;
        });
    }

    function applyPredictionToScoreModal(match, homeScore, awayScore) {
        if (!match) return;
        const hasPrediction = homeScore != null && awayScore != null;
        match.hasPrediction = hasPrediction;
        match.predictHome = hasPrediction ? homeScore : null;
        match.predictAway = hasPrediction ? awayScore : null;
        if (state.selectedMatch
            && state.selectedMatch.homeCode === match.homeCode
            && state.selectedMatch.awayCode === match.awayCode) {
            state.selectedMatch.hasPrediction = match.hasPrediction;
            state.selectedMatch.predictHome = match.predictHome;
            state.selectedMatch.predictAway = match.predictAway;
        }
        $$('#score-modal .score-btn').forEach((btn) => {
            const [h, a] = (btn.textContent || '').split(':').map((v) => parseInt(v, 10));
            btn.classList.toggle('selected', hasPrediction && h === homeScore && a === awayScore);
        });
        const deleteBtn = $('#modal-delete');
        if (deleteBtn) {
            deleteBtn.classList.toggle('hidden', !hasPrediction);
        }
    }

    async function refreshAfterPredictionChange() {
        state.todayLoaded = false;
        const predictBlock = $('#predict-matches');
        if (!predictBlock.classList.contains('hidden') && predictBlock.dataset.weekId) {
            await loadPredictMatches(parseInt(predictBlock.dataset.weekId, 10));
        }
        const myBlock = $('#my-predictions');
        if (!myBlock.classList.contains('hidden') && myBlock.dataset.weekId) {
            await loadMyPredictions(parseInt(myBlock.dataset.weekId, 10));
        }
        if ($('#screen-today').classList.contains('active')) {
            await loadTodayMatches();
        } else {
            await refreshLeaderboardByMode();
        }
        await loadWeeksGrid('#predict-weeks', showPredictWeek);
        await loadWeeksGrid('#my-weeks', showMyWeek);
    }

    function selectedLeaderboardWeekId() {
        return state.leaderboardMode === 'current' && state.currentWeekId ? state.currentWeekId : null;
    }

    async function refreshLeaderboardByMode() {
        await loadLeaderboard(selectedLeaderboardWeekId());
    }

    function showToast(msg, type) {
        const el = $('#toast');
        clearTimeout(state.toastHideTimer);
        clearTimeout(state.toastRemoveTimer);
        el.textContent = msg;
        el.className = 'toast ' + (type || '');
        void el.offsetWidth;
        el.classList.add('visible');
        state.toastHideTimer = setTimeout(() => {
            el.classList.remove('visible');
            state.toastRemoveTimer = setTimeout(() => el.classList.add('hidden'), MODAL_EXIT_MS);
        }, 2800);
    }

    function hideModal(modal) {
        if (!modal || modal.classList.contains('hidden')) return;
        modal.classList.add('hidden', 'closing');
        clearTimeout(modal.closeTimer);
        modal.closeTimer = setTimeout(() => modal.classList.remove('closing'), MODAL_EXIT_MS);
    }

    function matchKey(m) {
        return m.homeCode + '-' + m.awayCode + (m.cupMatchId != null ? '-' + m.cupMatchId : '');
    }

    function flashSavedScore() {
        const key = state.pendingScoreFlash;
        state.pendingScoreFlash = null;
        if (!key) return;
        const pill = document.querySelector('.screen.active .list-item[data-match-key="' + CSS.escape(key) + '"] .score-pill');
        if (!pill) return;
        pill.classList.remove('score-saved');
        void pill.offsetWidth;
        pill.classList.add('score-saved');
    }

    /** Cup ties past 90 minutes: points use the regulation score, shown next to the live/final one. */
    function scoreNoteSuffix(m) {
        return m && m.scoreNote ? ' · ' + escapeHtml(m.scoreNote) : '';
    }

    function renderMatchItem(m, onClick) {
        const li = document.createElement('li');
        let cls = 'list-item';
        if (m.weekBonus) cls += ' list-item-week-bonus';
        if (m.cup) {
            cls += ' list-item-cup cup-' + competitionCssKey(m.competition);
            if (m.hasPrediction) cls += ' cup-predicted';
            else if (m.canPredict) cls += ' needs-predict';
        } else if (m.hasPrediction) {
            cls += ' epl-predicted';
        } else if (m.canPredict) {
            cls += ' needs-predict';
        }
        li.className = cls;
        li.dataset.matchKey = matchKey(m);
        const metaBadges = [];
        if (m.weekBonus) metaBadges.push('<span class="badge badge-bonus">бонус</span>');
        const cupBadge = m.cup ? competitionBadgeHtml(m, !!m.hasPrediction) : '';
        li.innerHTML =
            '<div class="list-item-main">' +
            '<div class="list-item-title">' +
            '<span class="list-item-codes">' + escapeHtml(m.homeCode) + ' — ' + escapeHtml(m.awayCode) + '</span>' +
            cupBadge +
            '</div>' +
            '<div class="list-item-sub">' + escapeHtml(m.homeName) + ' vs ' + escapeHtml(m.awayName) + scoreNoteSuffix(m) + '</div>' +
            '</div>' +
            '<div class="list-item-meta">' +
            '<div class="score-pill">' + escapeHtml(matchScoreLabel(m)) + '</div>' +
            metaBadges.join('') +
            matchStatusBadge(m) +
            '</div>';
        if (onClick) li.addEventListener('click', () => onClick(m));
        return li;
    }

    function renderTeamMatchItem(m, onClick, kind) {
        const isNext = kind === 'next';
        const formClass = isNext ? 'form-dot-neutral' : teamFormDotClass(m);
        const li = document.createElement('li');
        li.className = 'list-item team-match-item ' + (isNext ? 'team-match-next' : 'team-match-past');
        const datePart = kickoffDateLabel(m.kickoff);
        const sub = isNext
            ? [datePart, (m.weekId != null ? (m.weekId + ' тур') : '')].filter(Boolean).join(' · ')
            : [(m.kickoff || ''), (m.weekId != null ? (m.weekId + ' тур') : '')].filter(Boolean).join(' · ');
        const metaMain = isNext
            ? '<div class="team-match-kick">' + escapeHtml(kickoffTimeLabel(m.kickoff)) + '</div>'
            : '<span class="form-dot ' + formClass + '" aria-hidden="true"></span>'
                + '<div class="score-pill">' + (m.homeScore != null ? (m.homeScore + ' : ' + m.awayScore) : '—') + '</div>';
        li.innerHTML =
            '<div class="list-item-main">' +
            '<div class="list-item-title">' + escapeHtml(m.homeCode || '') + ' — ' + escapeHtml(m.awayCode || '') + '</div>' +
            '<div class="list-item-sub">' + escapeHtml(sub) + '</div>' +
            '</div>' +
            '<div class="list-item-meta">' +
            metaMain +
            '</div>';
        if (onClick) li.addEventListener('click', () => onClick(m));
        return li;
    }

    function teamFormDotClass(match) {
        if (!state.selectedTeamCode) return 'form-dot-neutral';
        if (match.homeScore == null || match.awayScore == null) return 'form-dot-neutral';
        const teamIsHome = match.homeCode === state.selectedTeamCode;
        const teamScore = teamIsHome ? match.homeScore : match.awayScore;
        const oppScore = teamIsHome ? match.awayScore : match.homeScore;
        return formDotClassByScores(teamScore, oppScore);
    }

    function renderTodayMatchItem(m, onClick) {
        const li = document.createElement('li');
        let cls = 'list-item';
        if (m.weekBonus) cls += ' list-item-week-bonus';
        if (m.cup) {
            cls += ' list-item-cup cup-' + competitionCssKey(m.competition);
            if (m.hasPrediction) cls += ' cup-predicted';
            else if (m.canPredict) cls += ' needs-predict';
        } else if (m.hasPrediction) {
            cls += ' epl-predicted';
        } else {
            cls += ' needs-predict';
        }
        li.className = cls;
        li.dataset.matchKey = matchKey(m);
        const metaBadges = [];
        if (m.weekBonus) metaBadges.push('<span class="badge badge-bonus">бонус</span>');
        if (!m.hasPrediction && m.canPredict && !m.cup) {
            metaBadges.push('<span class="badge badge-warn">нет прогноза</span>');
        } else if (!m.hasPrediction && m.canPredict && m.cup) {
            metaBadges.push('<span class="badge badge-warn badge-cup-' + competitionCssKey(m.competition) + '">нет прогноза</span>');
        }
        const cupBadge = m.cup ? competitionBadgeHtml(m, !!m.hasPrediction) : '';
        li.innerHTML =
            '<div class="list-item-main">' +
            '<div class="list-item-title">' +
            '<span class="list-item-codes">' + escapeHtml(m.homeCode) + ' — ' + escapeHtml(m.awayCode) + '</span>' +
            cupBadge +
            '</div>' +
            '<div class="list-item-sub">' + escapeHtml(m.homeName) + ' vs ' + escapeHtml(m.awayName) + scoreNoteSuffix(m) + '</div>' +
            '</div>' +
            '<div class="list-item-meta">' +
            '<div class="score-pill">' + escapeHtml(todayScoreLabel(m)) + '</div>' +
            todayStatusBadge(m) +
            metaBadges.join('') +
            '</div>';
        if (onClick) li.addEventListener('click', () => onClick(m));
        return li;
    }

    function renderTodayMatchesList(matches) {
        const list = $('#today-match-list');
        list.innerHTML = '';
        const ordered = sortMatchesByKickoff(matches);
        if (!ordered.length) {
            list.innerHTML = '<li class="empty-state">Сегодня матчей нет</li>';
            return;
        }
        let lastGroup = null;
        ordered.forEach(m => {
            const group = todayGroupKey(m);
            if (group !== lastGroup) {
                lastGroup = group;
                const label = document.createElement('li');
                label.className = 'week-label';
                label.textContent = todayGroupLabel(m);
                list.appendChild(label);
            }
            list.appendChild(renderTodayMatchItem(m, openScoreModal));
        });
    }

    function openLiveModuleMatch(match) {
        if (isLiveNowMatch(match)) {
            openLiveMatchModal(match);
            return;
        }
        openScoreModal(match);
    }

    function renderHomeLiveModule(matches) {
        const liveMatches = (matches || []).filter(isLiveModuleMatch);
        const card = $('#home-live-card');
        const list = $('#home-live-list');
        if (!liveMatches.length) {
            card.classList.add('hidden');
            list.innerHTML = '';
            return;
        }

        card.classList.remove('hidden');
        list.innerHTML = '';
        liveMatches.forEach((m) => list.appendChild(renderTodayMatchItem(m, openLiveModuleMatch)));
    }

    function enqueueScoreNotification(match, previousScore, highlightTeam) {
        const previousParts = previousScore ? previousScore.split(':') : null;
        state.scoreNotificationsQueue.push({
            id: Date.now() + '-' + Math.random().toString(16).slice(2),
            homeCode: match.homeCode,
            awayCode: match.awayCode,
            homeScore: match.homeScore,
            awayScore: match.awayScore,
            homeLogo: match.homeLogo,
            awayLogo: match.awayLogo,
            prevHomeScore: previousParts ? Number(previousParts[0]) : null,
            prevAwayScore: previousParts ? Number(previousParts[1]) : null,
            highlightTeam
        });
        showNextScoreNotification();
    }

    function showNextScoreNotification() {
        if (state.activeScoreNotificationId || !state.scoreNotificationsQueue.length) {
            return;
        }
        const item = state.scoreNotificationsQueue.shift();
        state.activeScoreNotificationId = item.id;
        const container = $('#score-notifications');
        const alert = document.createElement('div');
        alert.className = 'score-alert';
        alert.dataset.notificationId = item.id;
        const hasPrevScore = Number.isInteger(item.prevHomeScore) && Number.isInteger(item.prevAwayScore);
        const initialHome = hasPrevScore ? item.prevHomeScore : item.homeScore;
        const initialAway = hasPrevScore ? item.prevAwayScore : item.awayScore;
        alert.innerHTML =
            '<div class="score-alert-body">' +
            '<img class="score-alert-logo" src="' + escapeHtml(item.homeLogo) + '" alt="' + escapeHtml(item.homeCode) + '" onerror="this.style.visibility=\'hidden\'">' +
            '<div class="score-alert-center">' +
            '<span class="score-alert-code score-alert-home-code">' + escapeHtml(item.homeCode) + '</span>' +
            '<span class="score-alert-score">' + initialHome + '-' + initialAway + '</span>' +
            '<span class="score-alert-code score-alert-away-code">' + escapeHtml(item.awayCode) + '</span>' +
            '</div>' +
            '<img class="score-alert-logo" src="' + escapeHtml(item.awayLogo) + '" alt="' + escapeHtml(item.awayCode) + '" onerror="this.style.visibility=\'hidden\'">' +
            '</div>' +
            '<button class="score-alert-close" aria-label="Закрыть">&#10005;</button>';

        const close = () => {
            if (alert.dataset.closing === '1') return;
            alert.dataset.closing = '1';
            alert.classList.add('closing');
            setTimeout(() => {
                alert.remove();
                if (state.activeScoreNotificationId === item.id) {
                    state.activeScoreNotificationId = null;
                }
                showNextScoreNotification();
            }, 320);
        };

        alert.querySelector('.score-alert-close').addEventListener('click', close);
        container.appendChild(alert);
        tg.HapticFeedback?.impactOccurred('medium');

        if (hasPrevScore) {
            setTimeout(() => {
                const scoreEl = alert.querySelector('.score-alert-score');
                const homeCodeEl = alert.querySelector('.score-alert-home-code');
                const awayCodeEl = alert.querySelector('.score-alert-away-code');
                if (!scoreEl || !homeCodeEl || !awayCodeEl) return;
                scoreEl.textContent = item.homeScore + '-' + item.awayScore;
                scoreEl.classList.remove('score-bump');
                void scoreEl.offsetWidth;
                scoreEl.classList.add('score-bump');
                if (item.highlightTeam === 'home' || item.highlightTeam === 'both') {
                    homeCodeEl.classList.add('goal-flash');
                }
                if (item.highlightTeam === 'away' || item.highlightTeam === 'both') {
                    awayCodeEl.classList.add('goal-flash');
                }
            }, 420);
        }

        setTimeout(close, 6000);
    }

    function processTodayScoreUpdates(matches, previousScoresByMatchId) {
        const nextScores = {};
        let scoresChanged = false;
        matches.forEach((m) => {
            const hasScore = m.homeScore != null && m.awayScore != null && !isNotStartedStatus(m.status);
            if (!hasScore) return;

            const score = m.homeScore + ':' + m.awayScore;
            const prev = previousScoresByMatchId[m.publicId];
            nextScores[m.publicId] = score;

            if (!state.todaySnapshotInitialized) {
                return;
            }

            if (prev == null) {
                if (score !== '0:0') {
                    enqueueScoreNotification(m, '0:0', 'both');
                    scoresChanged = true;
                }
                return;
            }

            if (prev !== score) {
                enqueueScoreNotification(m, prev, detectGoalHighlightTeam(prev, score) || 'both');
                scoresChanged = true;
            }
        });
        state.todayScoresByMatchId = nextScores;
        state.todaySnapshotInitialized = true;
        return scoresChanged;
    }

    async function loadProfile() {
        const profile = await api('/profile');
        state.profile = profile;
        state.currentWeekId = profile.currentWeekId;
        const user = tg.initDataUnsafe?.user;
        const name = user ? (user.first_name + (user.last_name ? ' ' + user.last_name : '')) : profile.login;
        $('#user-greeting').textContent = name + ' · ' + (profile.weekLabel || ('тур ' + profile.currentWeekId));
        const currentWeekBtn = $('#leaderboard-current-week-btn');
        if (currentWeekBtn && profile.currentWeekId) {
            currentWeekBtn.textContent = profile.currentWeekId + ' тур';
        }
        syncRecommenderToggle(profile.bettingRecommenderEnabled);
        syncRecommenderRefreshButton(!!profile.admin);
        syncAdminPanelButton(!!profile.admin);
        const verEl = $('.miniapp-version');
        if (verEl) {
            const base = verEl.getAttribute('data-base') || verEl.textContent.trim();
            verEl.setAttribute('data-base', base);
            verEl.textContent = profile.dnsHint ? base + ' · ' + profile.dnsHint : base;
        }
    }

    function syncRecommenderToggle(enabled) {
        const toggle = $('#betting-recommender-toggle');
        if (!toggle) return;
        toggle.checked = !!enabled;
    }

    function syncRecommenderRefreshButton(isAdmin) {
        const btn = $('#betting-recommender-refresh');
        if (!btn) return;
        btn.classList.toggle('hidden', !isAdmin);
    }

    function syncAdminPanelButton(isAdmin) {
        const btn = $('#profile-open-admin');
        if (!btn) return;
        btn.classList.toggle('hidden', !isAdmin);
    }

    function adminCurrentTableMeta() {
        return state.admin.tables.find((t) => t.id === state.admin.tableId) || null;
    }

    function adminTableLabel(tableId) {
        const t = state.admin.tables.find((x) => x.id === tableId);
        return t ? t.label : tableId;
    }

    function adminRowSummary(row, table) {
        if (!row) return '';
        const keys = (table && table.primaryKeys && table.primaryKeys.length)
            ? table.primaryKeys
            : Object.keys(row).slice(0, 3);
        const extra = Object.keys(row).filter((k) => keys.indexOf(k) < 0).slice(0, 2);
        const all = keys.concat(extra);
        return all.map((k) => k + '=' + (row[k] == null ? '∅' : String(row[k]))).join(' · ');
    }

    function adminFormatFieldValue(val) {
        if (val == null) return '';
        if (typeof val === 'object') return JSON.stringify(val);
        return String(val);
    }

    function adminSetBusy(busy) {
        state.admin.busy = !!busy;
        ['#admin-save-row', '#admin-delete-row', '#admin-new-row', '#admin-reload', '#admin-prev', '#admin-next'].forEach((sel) => {
            const el = $(sel);
            if (el) el.disabled = state.admin.busy;
        });
    }

    function adminSyncTableActions() {
        const table = adminCurrentTableMeta();
        const readOnly = table && table.readOnly;
        const noInsert = readOnly || (table && table.noInsert);
        const noDelete = readOnly || (table && table.noDelete);
        const newBtn = $('#admin-new-row');
        if (newBtn) newBtn.classList.toggle('hidden', !!noInsert);
        const saveBtn = $('#admin-save-row');
        if (saveBtn) saveBtn.classList.toggle('hidden', !!readOnly);
        const delBtn = $('#admin-delete-row');
        if (delBtn) delBtn.classList.toggle('hidden', !!noDelete || state.admin.isNew);
    }

    function adminConfirm(message) {
        return new Promise((resolve) => {
            if (tg.showConfirm) {
                tg.showConfirm(message, (ok) => resolve(!!ok));
                return;
            }
            resolve(window.confirm(message));
        });
    }

    function adminParseFieldValue(input, col) {
        const v = input.value;
        if (v === '') {
            return { empty: true, value: null };
        }
        const type = col.dataType || input.dataset.type || '';
        if (type === 'integer' || type === 'bigint' || type === 'smallint') {
            const n = parseInt(v, 10);
            if (!Number.isFinite(n)) {
                throw new Error('Поле ' + col.name + ': нужно целое число');
            }
            return { empty: false, value: n };
        }
        if (type === 'numeric' || type === 'double precision' || type === 'real') {
            const n = parseFloat(v.replace(',', '.'));
            if (!Number.isFinite(n)) {
                throw new Error('Поле ' + col.name + ': нужно число');
            }
            return { empty: false, value: n };
        }
        if (type === 'boolean') {
            if (v === 'true' || v === '1') return { empty: false, value: true };
            if (v === 'false' || v === '0') return { empty: false, value: false };
            throw new Error('Поле ' + col.name + ': true или false');
        }
        return { empty: false, value: v };
    }

    function adminCollectEditorValues(isNew) {
        const out = {};
        const table = adminCurrentTableMeta();
        const pkSet = new Set((table && table.primaryKeys) || []);
        state.admin.columns.forEach((col) => {
            const input = $('#admin-editor-fields [data-col="' + col.name + '"]');
            if (!input) return;
            const parsed = adminParseFieldValue(input, col);
            if (parsed.empty) {
                if (isNew) {
                    if (pkSet.has(col.name)) {
                        if (col.nullable) {
                            return;
                        }
                        throw new Error('Поле ' + col.name + ' обязательно');
                    }
                    if (!col.nullable) {
                        throw new Error('Поле ' + col.name + ' обязательно');
                    }
                    return;
                }
                return;
            }
            out[col.name] = parsed.value;
        });
        if (isNew && table && table.id === 'predict') {
            const hasMatch = Object.prototype.hasOwnProperty.call(out, 'match_id');
            const hasCup = Object.prototype.hasOwnProperty.call(out, 'cup_match_id');
            if (hasMatch === hasCup) {
                throw new Error('Укажите match_id или cup_match_id (ровно одно)');
            }
        }
        if (!isNew && state.admin.editOriginal) {
            const changed = {};
            state.admin.columns.forEach((col) => {
                const input = $('#admin-editor-fields [data-col="' + col.name + '"]');
                if (!input || input.readOnly) return;
                const parsed = adminParseFieldValue(input, col);
                const prevStr = adminFormatFieldValue(state.admin.editOriginal[col.name]);
                const nextStr = parsed.empty ? '' : adminFormatFieldValue(parsed.value);
                if (prevStr === nextStr) return;
                if (parsed.empty && !col.nullable) {
                    throw new Error('Поле ' + col.name + ' обязательно');
                }
                changed[col.name] = parsed.empty ? null : parsed.value;
            });
            if (!Object.keys(changed).length) {
                throw new Error('Нет изменений');
            }
            return changed;
        }
        return out;
    }

    function adminRenderEditorFields(row, isNew) {
        const wrap = $('#admin-editor-fields');
        wrap.innerHTML = '';
        const table = adminCurrentTableMeta();
        const pkSet = new Set((table && table.primaryKeys) || []);
        state.admin.columns.forEach((col) => {
            const label = document.createElement('label');
            label.className = 'admin-editor-field';
            const title = document.createElement('span');
            title.textContent = col.name + (col.nullable ? '' : ' *');
            let control;
            if (col.dataType === 'boolean') {
                control = document.createElement('select');
                ['', 'true', 'false'].forEach((optVal) => {
                    const opt = document.createElement('option');
                    opt.value = optVal;
                    opt.textContent = optVal === '' ? '—' : optVal;
                    control.appendChild(opt);
                });
                const raw = row[col.name];
                control.value = raw === true ? 'true' : raw === false ? 'false' : '';
            } else {
                control = document.createElement('input');
                control.type = 'text';
                control.value = adminFormatFieldValue(row[col.name]);
                control.placeholder = col.defaultValue || col.dataType;
            }
            control.dataset.col = col.name;
            control.dataset.type = col.dataType;
            if (!isNew && pkSet.has(col.name)) {
                control.readOnly = true;
            }
            if (col.name === 'password') {
                control.readOnly = true;
                control.value = '***';
            }
            label.appendChild(title);
            label.appendChild(control);
            wrap.appendChild(label);
        });
    }

    function adminCloseEditor() {
        $('#admin-editor').classList.add('hidden');
        state.admin.editPk = null;
        state.admin.editOriginal = null;
        state.admin.editTableId = null;
        state.admin.isNew = false;
    }

    function adminBeginTableLoad() {
        state.admin.tableLoading = true;
        adminCloseEditor();
        state.admin.rows = [];
        state.admin.total = 0;
        adminRenderRowsList();
        const meta = $('#admin-rows-meta');
        if (meta) {
            meta.textContent = adminTableLabel(state.admin.tableId) + ': загрузка…';
        }
    }

    function adminEnsureEditorTable() {
        if (state.admin.tableLoading) {
            throw new Error('Дождитесь загрузки таблицы');
        }
        if (state.admin.editTableId != null && state.admin.editTableId !== state.admin.tableId) {
            throw new Error('Таблица сменилась — откройте строку заново');
        }
    }

    function adminOpenEditor(row, isNew) {
        if (state.admin.tableLoading) {
            return;
        }
        const table = adminCurrentTableMeta();
        if (table && table.readOnly && !isNew) {
            showToast('Таблица только для чтения', 'error');
            return;
        }
        state.admin.editTableId = state.admin.tableId;
        state.admin.isNew = !!isNew;
        state.admin.editOriginal = isNew ? null : Object.assign({}, row);
        if (!isNew && table) {
            const pk = {};
            table.primaryKeys.forEach((k) => {
                pk[k] = row[k];
            });
            state.admin.editPk = pk;
        } else {
            state.admin.editPk = null;
        }
        $('#admin-editor-title').textContent = isNew
            ? 'Новая строка · ' + adminTableLabel(state.admin.tableId)
            : 'Редактирование · ' + adminRowSummary(row, table);
        adminRenderEditorFields(row || {}, isNew);
        adminSyncTableActions();
        $('#admin-editor').classList.remove('hidden');
    }

    function adminRenderRowsList() {
        const list = $('#admin-rows-list');
        list.innerHTML = '';
        const table = state.admin.tables.find((t) => t.id === state.admin.tableId);
        if (!state.admin.rows.length) {
            list.innerHTML = '<li class="empty-state">Нет строк</li>';
            return;
        }
        state.admin.rows.forEach((row) => {
            const li = document.createElement('li');
            li.className = 'admin-row-item';
            li.textContent = adminRowSummary(row, table);
            li.addEventListener('click', () => adminOpenEditor(row, false));
            list.appendChild(li);
        });
    }

    function adminUpdateRowsMeta() {
        const el = $('#admin-rows-meta');
        if (!el) return;
        const from = state.admin.total === 0 ? 0 : state.admin.offset + 1;
        const to = Math.min(state.admin.offset + state.admin.rows.length, state.admin.total);
        el.textContent = adminTableLabel(state.admin.tableId)
            + ': ' + from + '–' + to + ' из ' + state.admin.total;
    }

    async function adminLoadTables() {
        state.admin.tables = await api('/admin/data/tables');
        const select = $('#admin-table-select');
        select.innerHTML = '';
        state.admin.tables.forEach((t) => {
            const opt = document.createElement('option');
            opt.value = t.id;
            opt.textContent = t.label;
            select.appendChild(opt);
        });
        if (state.admin.tables.some((t) => t.id === state.admin.tableId)) {
            select.value = state.admin.tableId;
        } else if (state.admin.tables.length) {
            state.admin.tableId = state.admin.tables[0].id;
            select.value = state.admin.tableId;
        }
        adminSyncTableActions();
    }

    async function adminLoadRows() {
        const tableId = state.admin.tableId;
        const token = ++state.admin.rowLoadToken;
        const q = state.admin.query ? ('&q=' + encodeURIComponent(state.admin.query)) : '';
        const path = '/admin/data/' + encodeURIComponent(tableId)
            + '/rows?limit=' + state.admin.limit + '&offset=' + state.admin.offset + q;
        const data = await api(path);
        if (token !== state.admin.rowLoadToken || tableId !== state.admin.tableId) {
            return;
        }
        state.admin.rows = data.rows || [];
        state.admin.total = data.total || 0;
        state.admin.limit = data.limit || state.admin.limit;
        state.admin.offset = data.offset || 0;
        adminCloseEditor();
        adminRenderRowsList();
        adminUpdateRowsMeta();
        adminSyncTableActions();
        const prevBtn = $('#admin-prev');
        const nextBtn = $('#admin-next');
        if (prevBtn) prevBtn.disabled = state.admin.offset <= 0;
        if (nextBtn) {
            nextBtn.disabled = state.admin.offset + state.admin.rows.length >= state.admin.total;
        }
        if (state.admin.rows.length === 0 && state.admin.offset > 0) {
            state.admin.offset = Math.max(0, state.admin.offset - state.admin.limit);
            return adminLoadRows();
        }
    }

    async function adminLoadColumnsAndRows() {
        adminBeginTableLoad();
        const tableId = state.admin.tableId;
        const token = ++state.admin.columnLoadToken;
        try {
            const columns = await api('/admin/data/' + encodeURIComponent(tableId) + '/columns');
            if (token !== state.admin.columnLoadToken || tableId !== state.admin.tableId) {
                return;
            }
            state.admin.columns = columns;
            adminSyncTableActions();
            await adminLoadRows();
        } finally {
            if (token === state.admin.columnLoadToken && tableId === state.admin.tableId) {
                state.admin.tableLoading = false;
            }
        }
    }

    async function openAdminPanel() {
        if (!(state.profile && state.profile.admin)) {
            showToast('Доступ только для администратора', 'error');
            return;
        }
        state.adminPanelOpened = true;
        state.admin.offset = 0;
        state.admin.visual.tab = 'matches';
        $('#admin-modal').classList.remove('hidden');
        tg.BackButton.show();
        adminSetTab('matches');
        try {
            await adminVisualLoadMatches();
        } catch (e) {
            showToast(e.message || 'Не удалось загрузить админку', 'error');
        }
    }

    function closeAdminPanel() {
        hideModal($('#admin-modal'));
        state.adminPanelOpened = false;
        adminCloseEditor();
        adminVisualCloseEditor();
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        } else {
            tg.BackButton.show();
        }
    }

    function adminClearAppCaches() {
        Object.keys(state.apiCache).forEach((k) => delete state.apiCache[k]);
        state.chartLoaded = false;
        state.todayLoaded = false;
    }

    async function adminSaveRow() {
        if (state.admin.busy) return;
        const table = adminCurrentTableMeta();
        if (table && table.readOnly) return;
        adminSetBusy(true);
        try {
            adminEnsureEditorTable();
            const values = adminCollectEditorValues(state.admin.isNew);
            const body = {
                values: values,
                primaryKey: state.admin.isNew ? null : state.admin.editPk,
                mode: state.admin.isNew ? 'create' : 'update'
            };
            const res = await api('/admin/data/' + encodeURIComponent(state.admin.tableId) + '/row', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            adminClearAppCaches();
            showToast((res.message || 'Сохранено') + '. Очки/зачёт пересчитываются отдельно.', 'success');
            await adminLoadRows();
        } finally {
            adminSetBusy(false);
        }
    }

    async function adminDeleteRow() {
        if (state.admin.busy || !state.admin.editPk || state.admin.isNew) return;
        const table = adminCurrentTableMeta();
        if (table && (table.readOnly || table.noDelete)) return;
        try {
            adminEnsureEditorTable();
        } catch (e) {
            showToast(e.message, 'error');
            return;
        }
        const tableIdSnap = state.admin.tableId;
        const pkSnap = Object.assign({}, state.admin.editPk);
        const rowSnap = state.admin.editOriginal ? Object.assign({}, state.admin.editOriginal) : null;
        const ok = await adminConfirm(
            'Удалить строку?\n' + adminTableLabel(tableIdSnap) + '\n' + adminRowSummary(rowSnap, table)
        );
        if (!ok) return;
        if (tableIdSnap !== state.admin.tableId || state.admin.editTableId !== tableIdSnap) {
            showToast('Таблица сменилась — откройте строку заново', 'error');
            return;
        }
        adminSetBusy(true);
        try {
            const res = await api('/admin/data/' + encodeURIComponent(tableIdSnap) + '/row', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ primaryKey: pkSnap, values: null, mode: 'update' })
            });
            adminClearAppCaches();
            showToast(res.message || 'Удалено', 'success');
            await adminLoadRows();
        } finally {
            adminSetBusy(false);
        }
    }

    function adminSetTab(tab) {
        state.admin.visual.tab = tab;
        document.querySelectorAll('.admin-tab').forEach((btn) => {
            btn.classList.toggle('admin-tab-active', btn.dataset.adminTab === tab);
        });
        ['matches', 'cups', 'predictions', 'raw'].forEach((id) => {
            const el = $('#admin-panel-' + id);
            if (el) el.classList.toggle('hidden', id !== tab);
        });
        if (tab !== 'matches' && tab !== 'cups') {
            $('#admin-visual-match-editor').classList.add('hidden');
        }
        if (tab !== 'predictions') {
            adminVisualClosePredEditor();
        }
        if (tab === 'raw' && !state.admin.tables.length) {
            adminLoadTables().then(() => adminLoadColumnsAndRows()).catch(() => {});
        }
        if (tab === 'cups') {
            adminVisualLoadCups().catch((e) => showToast(e.message || 'Ошибка', 'error'));
        }
        if (tab === 'predictions') {
            adminVisualLoadPredictions().catch((e) => showToast(e.message || 'Ошибка', 'error'));
        }
    }

    function adminVisualKickoffToInput(iso) {
        if (!iso) return '';
        return iso.length >= 16 ? iso.slice(0, 16) : iso;
    }

    function adminVisualKickoffFromInput(val) {
        if (!val) return null;
        return val.length === 16 ? val + ':00' : val;
    }

    const ADMIN_FIXED_STATUSES = ['ns', 'pst', 'ft', 'canc'];

    function renderScoreGrid(container, selectedHome, selectedAway, onPick) {
        if (!container) return;
        container.innerHTML = '';
        for (let h = 0; h <= 5; h++) {
            for (let a = 0; a <= 5; a++) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'score-btn';
                btn.textContent = h + ':' + a;
                if (selectedHome === h && selectedAway === a) btn.classList.add('selected');
                btn.addEventListener('click', () => onPick(h, a));
                container.appendChild(btn);
            }
        }
    }

    function adminIsLiveClockStatus(status) {
        if (!status) return false;
        return ADMIN_FIXED_STATUSES.indexOf(status) < 0;
    }

    function adminRenderStatusChips(currentStatus, onSelect) {
        const wrap = $('#admin-visual-status-chips');
        const liveEl = $('#admin-visual-status-live');
        if (!wrap || !liveEl) return;
        wrap.innerHTML = '';
        if (adminIsLiveClockStatus(currentStatus)) {
            liveEl.textContent = 'Live: ' + currentStatus + ' — меняйте только через ESPN-sync';
            liveEl.classList.remove('hidden');
            wrap.classList.add('hidden');
            return;
        }
        liveEl.classList.add('hidden');
        wrap.classList.remove('hidden');
        ADMIN_FIXED_STATUSES.forEach((code) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'admin-btn admin-status-chip'
                + (currentStatus === code ? ' admin-status-chip-active' : '');
            btn.textContent = code;
            btn.addEventListener('click', () => onSelect(code));
            wrap.appendChild(btn);
        });
    }

    function adminEffectiveStatusDraft() {
        const v = state.admin.visual;
        if (adminIsLiveClockStatus(v.originalStatus)) return null;
        if (v.statusDraft != null) return v.statusDraft;
        return v.originalStatus || 'ns';
    }

    function adminUserById(userId) {
        return (state.admin.visual.usersCache || []).find((u) => u.id === userId) || null;
    }

    function adminVisualFillPredMatchHeader(match) {
        if (!match) return;
        setLogoSrc($('#admin-visual-pred-home-logo'), match.homeLogo || '');
        setLogoSrc($('#admin-visual-pred-away-logo'), match.awayLogo || '');
        const hc = $('#admin-visual-pred-home-code');
        const ac = $('#admin-visual-pred-away-code');
        if (hc) hc.textContent = match.homeCode || '—';
        if (ac) ac.textContent = match.awayCode || '—';
    }

    function adminVisualFillPredUser(p) {
        const root = $('#admin-visual-pred-user');
        if (!root || !p) return;
        root.replaceChildren();
        const cached = adminUserById(p.userId);
        const loginEl = document.createElement('div');
        loginEl.className = 'admin-pred-user-login';
        loginEl.textContent = (cached && cached.login) || p.login || ('user#' + p.userId);
        root.appendChild(loginEl);
        const meta = document.createElement('div');
        const tg = p.telegramId != null ? p.telegramId : (cached && cached.telegramId);
        const role = p.role != null ? p.role : (cached && cached.role);
        meta.textContent = 'id ' + p.userId
            + ' · tg ' + (tg || '—')
            + (role ? ' · ' + role : '');
        root.appendChild(meta);
    }

    function adminRenderAdminPredictionRow(p, match, onClick) {
        const li = document.createElement('li');
        li.className = 'admin-pred-row' + (onClick ? ' admin-row-item-clickable' : '');
        const teams = document.createElement('div');
        teams.className = 'admin-pred-row-teams';
        const imgH = document.createElement('img');
        setLogoSrc(imgH, (match && match.homeLogo) || '');
        imgH.alt = (match && match.homeCode) || '';
        const codes = document.createElement('span');
        codes.className = 'admin-pred-row-codes';
        codes.textContent = ((match && match.homeCode) || '?') + '–' + ((match && match.awayCode) || '?');
        const imgA = document.createElement('img');
        setLogoSrc(imgA, (match && match.awayLogo) || '');
        imgA.alt = (match && match.awayCode) || '';
        teams.appendChild(imgH);
        teams.appendChild(codes);
        teams.appendChild(imgA);
        const body = document.createElement('div');
        body.className = 'admin-pred-row-body';
        const meta = document.createElement('div');
        meta.className = 'admin-pred-row-meta';
        const ph = p.homeScore != null ? p.homeScore : p.predictHome;
        const pa = p.awayScore != null ? p.awayScore : p.predictAway;
        const sc = (ph != null && pa != null) ? (ph + ':' + pa) : '—';
        let metaTxt = sc;
        if (p.points != null) metaTxt += ' · ' + p.points + ' очк';
        if (p.weekBonus) metaTxt += ' · бонус';
        if (p.matchStatus) metaTxt += ' · ' + p.matchStatus;
        if (p.kind === 'cup') metaTxt = 'кубок · ' + metaTxt;
        meta.textContent = metaTxt;
        if (p.login) {
            const userEl = document.createElement('div');
            userEl.className = 'admin-pred-row-user';
            userEl.textContent = p.login;
            body.appendChild(userEl);
        }
        body.appendChild(meta);
        li.appendChild(teams);
        li.appendChild(body);
        if (onClick) li.addEventListener('click', onClick);
        return li;
    }

    async function adminVisualEnsureWeeks() {
        const weeks = await api('/weeks');
        const select = $('#admin-visual-week');
        if (!select) return;
        select.innerHTML = '';
        weeks.forEach((w) => {
            const opt = document.createElement('option');
            opt.value = String(w.id);
            opt.textContent = 'Тур ' + w.id;
            select.appendChild(opt);
        });
        if (!state.admin.visual.weekId && weeks.length) {
            const cur = state.profile && state.profile.currentWeekId;
            state.admin.visual.weekId = weeks.some((w) => w.id === cur) ? cur : weeks[weeks.length - 1].id;
        }
        if (state.admin.visual.weekId) select.value = String(state.admin.visual.weekId);
    }

    async function adminVisualLoadMatches() {
        await adminVisualEnsureWeeks();
        const weekId = state.admin.visual.weekId || parseInt($('#admin-visual-week').value, 10);
        state.admin.visual.weekId = weekId;
        const rows = await api('/admin/matches?weekId=' + encodeURIComponent(weekId));
        const list = $('#admin-visual-matches-list');
        const hint = $('#admin-visual-matches-hint');
        list.innerHTML = '';
        if (hint) hint.textContent = 'Матчи тура ' + weekId;
        rows.forEach((row) => {
            const li = renderMatchItem(row.match, () => adminVisualOpenMatch(row.match.publicId, false));
            if (row.espnEditBlocked) li.classList.add('admin-row-blocked');
            list.appendChild(li);
        });
        adminVisualCloseEditor();
    }

    async function adminVisualLoadCups() {
        const rows = await api('/admin/cup-matches/today');
        const list = $('#admin-visual-cups-list');
        list.innerHTML = '';
        rows.forEach((row) => {
            const li = renderMatchItem(row.match, () => adminVisualOpenMatch(row.match.publicId, true));
            if (row.espnEditBlocked) li.classList.add('admin-row-blocked');
            list.appendChild(li);
        });
    }

    async function adminVisualEnsureUsersCache() {
        if (state.admin.visual.usersCache) return;
        state.admin.visual.usersCache = await api('/admin/users');
        const filter = $('#admin-pred-user-filter');
        if (!filter) return;
        state.admin.visual.usersCache.forEach((u) => {
            const opt = document.createElement('option');
            opt.value = String(u.id);
            opt.textContent = u.login + ' (id ' + u.id + ')';
            filter.appendChild(opt);
        });
    }

    async function adminVisualEnsurePredWeeks() {
        const weeks = await api('/weeks');
        const select = $('#admin-pred-week');
        if (!select) return;
        select.innerHTML = '';
        weeks.forEach((w) => {
            const opt = document.createElement('option');
            opt.value = String(w.id);
            opt.textContent = 'Тур ' + w.id;
            select.appendChild(opt);
        });
        if (!state.admin.visual.predWeekId && weeks.length) {
            const cur = state.profile && state.profile.currentWeekId;
            state.admin.visual.predWeekId = weeks.some((w) => w.id === cur) ? cur : weeks[weeks.length - 1].id;
        }
        if (state.admin.visual.predWeekId) select.value = String(state.admin.visual.predWeekId);
    }

    async function adminVisualLoadPredictions() {
        await adminVisualEnsureUsersCache();
        const scopeEl = $('#admin-pred-scope');
        const scope = scopeEl ? scopeEl.value : 'week';
        state.admin.visual.predScope = scope;
        const weekWrap = $('#admin-pred-week-wrap');
        if (weekWrap) weekWrap.classList.toggle('hidden', scope !== 'week');
        let path = '/admin/predictions?scope=' + encodeURIComponent(scope);
        if (scope === 'week') {
            await adminVisualEnsurePredWeeks();
            const weekId = parseInt($('#admin-pred-week').value, 10);
            state.admin.visual.predWeekId = weekId;
            path += '&weekId=' + encodeURIComponent(weekId);
        }
        const uf = $('#admin-pred-user-filter');
        if (uf && uf.value) path += '&userId=' + encodeURIComponent(uf.value);
        const rows = await api(path);
        state.admin.visual.predRows = rows;
        const list = $('#admin-pred-list');
        const hint = $('#admin-pred-list-hint');
        list.innerHTML = '';
        if (hint) {
            hint.textContent = scope === 'week'
                ? 'Прогнозы тура ' + state.admin.visual.predWeekId
                : 'Прогнозы кубковых матчей сегодня';
        }
        rows.forEach((item) => {
            const mini = {
                homeCode: item.homeCode,
                awayCode: item.awayCode,
                homeLogo: item.homeLogo,
                awayLogo: item.awayLogo
            };
            const row = {
                userId: item.userId,
                login: item.login,
                homeScore: item.predictHome,
                awayScore: item.predictAway,
                points: item.points,
                weekBonus: item.weekBonus,
                matchStatus: item.matchStatus,
                kind: item.kind
            };
            list.appendChild(adminRenderAdminPredictionRow(row, mini, () => {
                adminVisualOpenPredFromListItem(item);
            }));
        });
        if (!rows.length) {
            const li = document.createElement('li');
            li.className = 'admin-row-item';
            li.textContent = 'Нет прогнозов';
            list.appendChild(li);
        }
        adminVisualClosePredEditor();
    }

    function adminVisualClosePredEditor() {
        $('#admin-visual-prediction-editor').classList.add('hidden');
        const addBar = $('#admin-pred-add-toolbar');
        if (addBar) addBar.classList.add('hidden');
        state.admin.visual.predEdit = null;
    }

    function adminPredMatchMini(item) {
        return {
            homeCode: item.homeCode,
            awayCode: item.awayCode,
            homeLogo: item.homeLogo,
            awayLogo: item.awayLogo
        };
    }

    function adminVisualOpenPredFromListItem(item) {
        adminVisualOpenPredEditor({
            userId: item.userId,
            login: item.login,
            telegramId: item.telegramId,
            role: item.role,
            homeScore: item.predictHome,
            awayScore: item.predictAway
        }, false, {
            isCup: item.kind === 'cup',
            matchPublicId: item.kind === 'cup' ? item.cupMatchId : item.matchPublicId,
            matchMini: adminPredMatchMini(item)
        });
    }

    function adminVisualCloseEditor() {
        $('#admin-visual-match-editor').classList.add('hidden');
        adminVisualClosePredEditor();
        state.admin.visual.selectedPublicId = null;
        state.admin.visual.detail = null;
        state.admin.visual.statusDraft = null;
    }

    async function adminVisualOpenMatch(publicId, isCup) {
        const path = isCup
            ? '/admin/cup-matches/' + encodeURIComponent(publicId)
            : '/admin/matches/' + encodeURIComponent(publicId);
        const detail = await api(path);
        state.admin.visual.selectedPublicId = publicId;
        state.admin.visual.isCup = isCup;
        state.admin.visual.detail = detail;
        const m = detail.match;
        state.admin.visual.editHome = m.homeScore;
        state.admin.visual.editAway = m.awayScore;
        state.admin.visual.originalHome = m.homeScore;
        state.admin.visual.originalAway = m.awayScore;
        state.admin.visual.originalStatus = m.status || '';
        state.admin.visual.originalKickoff = detail.kickoffLocal || '';
        state.admin.visual.statusDraft = adminIsLiveClockStatus(m.status) ? null : (m.status || 'ns');
        adminVisualClosePredEditor();
        $('#admin-visual-match-title').textContent = m.homeCode + ' – ' + m.awayCode
            + (m.cup ? ' · ' + (m.competition || 'cup') : '');
        const warn = $('#admin-visual-espn-warn');
        if (detail.espnEditBlocked) {
            warn.textContent = 'ESPN-sync может перезаписать правки. Сохранение заблокировано (409).';
            warn.classList.remove('hidden');
        } else {
            warn.classList.add('hidden');
        }
        const rh = $('#admin-visual-recalc-hint');
        if (detail.missingPredictionsOnRecalc > 0) {
            rh.textContent = 'При FT-save auto-recalc может добавить до '
                + detail.missingPredictionsOnRecalc + ' прогнозов (−1/0).';
            rh.classList.remove('hidden');
        } else {
            rh.classList.add('hidden');
        }
        const cupExtra = $('#admin-visual-cup-extra');
        if (isCup && (detail.aetHomeScore != null || detail.penHomeScore != null)) {
            const parts = [];
            if (detail.aetHomeScore != null && detail.aetAwayScore != null) {
                parts.push('AET ' + detail.aetHomeScore + ':' + detail.aetAwayScore);
            }
            if (detail.penHomeScore != null && detail.penAwayScore != null) {
                parts.push('пен. ' + detail.penHomeScore + ':' + detail.penAwayScore);
            }
            cupExtra.textContent = parts.join(' · ') + ' (только чтение, ESPN)';
            cupExtra.classList.remove('hidden');
        } else if (cupExtra) {
            cupExtra.classList.add('hidden');
        }
        const statusPick = (code) => {
            state.admin.visual.statusDraft = code;
            adminRenderStatusChips(code, statusPick);
        };
        adminRenderStatusChips(adminEffectiveStatusDraft(), statusPick);
        $('#admin-visual-kickoff').value = adminVisualKickoffToInput(detail.kickoffLocal);
        const grid = $('#admin-visual-score-grid');
        const pickScore = (h, a) => {
            state.admin.visual.editHome = h;
            state.admin.visual.editAway = a;
            renderScoreGrid(grid, h, a, pickScore);
        };
        renderScoreGrid(grid, m.homeScore, m.awayScore, pickScore);
        $('#admin-visual-match-editor').classList.remove('hidden');
    }

    function adminVisualOpenPredEditor(p, isNew, ctx) {
        const c = ctx || {};
        const isCup = c.isCup != null ? c.isCup : !!state.admin.visual.isCup;
        const publicId = c.matchPublicId != null
            ? c.matchPublicId
            : (isCup ? p.cupMatchId : (p.matchPublicId || state.admin.visual.selectedPublicId));
        if (!publicId) return;
        state.admin.visual.predEdit = {
            userId: p.userId,
            login: p.login,
            home: p.homeScore,
            away: p.awayScore,
            isNew: !!isNew,
            isCup,
            matchPublicId: publicId
        };
        $('#admin-visual-pred-editor-title').textContent = isNew ? 'Новый прогноз' : 'Прогноз';
        const match = c.matchMini
            || (state.admin.visual.detail && state.admin.visual.detail.match)
            || null;
        adminVisualFillPredMatchHeader(match);
        adminVisualFillPredUser(p);
        const delBtn = $('#admin-visual-pred-delete');
        if (delBtn) delBtn.classList.toggle('hidden', !!isNew);
        const grid = $('#admin-visual-pred-score-grid');
        const pick = (h, a) => {
            state.admin.visual.predEdit.home = h;
            state.admin.visual.predEdit.away = a;
            renderScoreGrid(grid, h, a, pick);
        };
        const h0 = p.homeScore != null ? p.homeScore : 0;
        const a0 = p.awayScore != null ? p.awayScore : 0;
        state.admin.visual.predEdit.home = h0;
        state.admin.visual.predEdit.away = a0;
        renderScoreGrid(grid, h0, a0, pick);
        $('#admin-visual-prediction-editor').classList.remove('hidden');
    }

    async function adminVisualBeginAddPrediction() {
        await adminVisualEnsureUsersCache();
        const scope = state.admin.visual.predScope || ($('#admin-pred-scope') && $('#admin-pred-scope').value);
        const matchSelect = $('#admin-pred-add-match');
        const userSelect = $('#admin-pred-add-user');
        if (!matchSelect || !userSelect) return;
        matchSelect.innerHTML = '';
        if (scope === 'week') {
            const weekId = state.admin.visual.predWeekId;
            const matches = await api('/admin/matches?weekId=' + encodeURIComponent(weekId));
            matches.forEach((row) => {
                const m = row.match;
                const opt = document.createElement('option');
                opt.value = 'epl:' + m.publicId;
                opt.textContent = m.homeCode + ' – ' + m.awayCode;
                opt.dataset.kind = 'epl';
                matchSelect.appendChild(opt);
            });
        } else {
            const cups = await api('/admin/cup-matches/today');
            cups.forEach((row) => {
                const m = row.match;
                const opt = document.createElement('option');
                opt.value = 'cup:' + m.publicId;
                opt.textContent = m.homeCode + ' – ' + m.awayCode + (m.competition ? ' · ' + m.competition : '');
                opt.dataset.kind = 'cup';
                matchSelect.appendChild(opt);
            });
        }
        if (!matchSelect.options.length) {
            showToast('Нет матчей в выбранном источнике', 'error');
            return;
        }
        await adminVisualRefreshAddPredictionUsers();
        matchSelect.onchange = () => {
            adminVisualRefreshAddPredictionUsers().catch((e) => showToast(e.message || 'Ошибка', 'error'));
        };
        $('#admin-pred-add-toolbar').classList.remove('hidden');
    }

    let adminPredAddUsersReq = 0;

    async function adminVisualRefreshAddPredictionUsers() {
        const matchSelect = $('#admin-pred-add-match');
        const userSelect = $('#admin-pred-add-user');
        if (!matchSelect || !userSelect || !matchSelect.value) return;
        const parts = matchSelect.value.split(':');
        const kind = parts[0];
        const publicId = parseInt(parts[1], 10);
        const reqId = ++adminPredAddUsersReq;
        const detailPath = kind === 'cup' ? '/admin/cup-matches/' : '/admin/matches/';
        const detail = await api(detailPath + encodeURIComponent(publicId));
        if (reqId !== adminPredAddUsersReq) return;
        const existing = new Set((detail.predictions || []).map((p) => p.userId));
        userSelect.innerHTML = '';
        const candidates = (state.admin.visual.usersCache || []).filter((u) => !existing.has(u.id));
        candidates.forEach((u) => {
            const opt = document.createElement('option');
            opt.value = String(u.id);
            opt.textContent = u.login + ' (id ' + u.id + ')';
            userSelect.appendChild(opt);
        });
        if (!candidates.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.textContent = 'Все пользователи уже сделали прогноз';
            userSelect.appendChild(opt);
        }
    }

    async function adminVisualConfirmAddPrediction() {
        const matchSelect = $('#admin-pred-add-match');
        const userSelect = $('#admin-pred-add-user');
        if (!matchSelect || !userSelect || !userSelect.value) return;
        const parts = matchSelect.value.split(':');
        const kind = parts[0];
        const publicId = parseInt(parts[1], 10);
        const userId = parseInt(userSelect.value, 10);
        const u = (state.admin.visual.usersCache || []).find((x) => x.id === userId);
        const detailPath = kind === 'cup' ? '/admin/cup-matches/' : '/admin/matches/';
        const detail = await api(detailPath + encodeURIComponent(publicId));
        adminVisualOpenPredEditor({
            userId,
            login: u ? u.login : String(userId),
            telegramId: u ? u.telegramId : null,
            role: u ? u.role : null,
            homeScore: null,
            awayScore: null
        }, true, {
            isCup: kind === 'cup',
            matchPublicId: publicId,
            matchMini: detail.match
        });
        $('#admin-pred-add-toolbar').classList.add('hidden');
    }

    async function adminVisualSavePrediction() {
        const ed = state.admin.visual.predEdit;
        if (!ed) return;
        const body = {
            userId: ed.userId,
            homeScore: ed.home,
            awayScore: ed.away
        };
        if (ed.isCup) body.cupMatchId = ed.matchPublicId;
        else body.matchPublicId = ed.matchPublicId;
        const res = await api('/admin/predictions', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        adminClearAppCaches();
        showToast(res.message || 'Сохранено', 'success');
        adminVisualClosePredEditor();
        if (state.admin.visual.tab === 'predictions') {
            await adminVisualLoadPredictions();
        } else if (state.admin.visual.selectedPublicId) {
            await adminVisualOpenMatch(ed.matchPublicId, ed.isCup);
        }
    }

    async function adminVisualDeletePrediction() {
        const ed = state.admin.visual.predEdit;
        if (!ed || ed.isNew) return;
        const ok = await adminConfirm('Удалить прогноз ' + ed.login + '?');
        if (!ok) return;
        const body = { userId: ed.userId };
        if (ed.isCup) body.cupMatchId = ed.matchPublicId;
        else body.matchPublicId = ed.matchPublicId;
        const res = await api('/admin/predictions', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        adminClearAppCaches();
        showToast(res.message || 'Удалено', 'success');
        adminVisualClosePredEditor();
        if (state.admin.visual.tab === 'predictions') {
            await adminVisualLoadPredictions();
        } else if (state.admin.visual.selectedPublicId) {
            await adminVisualOpenMatch(ed.matchPublicId, ed.isCup);
        }
    }

    async function adminVisualSaveMatch() {
        const publicId = state.admin.visual.selectedPublicId;
        if (!publicId) return;
        const detail = state.admin.visual.detail;
        if (detail && detail.espnEditBlocked) {
            showToast('Сохранение заблокировано: ESPN-sync активен', 'error');
            return;
        }
        const body = {};
        const v = state.admin.visual;
        const scoreChanged = v.editHome !== v.originalHome || v.editAway !== v.originalAway;
        if (scoreChanged) {
            if (v.editHome != null) body.homeScore = v.editHome;
            if (v.editAway != null) body.awayScore = v.editAway;
        }
        const st = adminEffectiveStatusDraft();
        if (st != null && st !== v.originalStatus) {
            if (st === 'ft' && v.originalStatus !== 'ft') {
                const ok = await adminConfirm(
                    'Поставить статус FT? Будет пересчёт очков (и возможны авто-прогнозы −1/0). '
                    + 'Уведомления в Telegram — как при обычном завершении матча ESPN.'
                );
                if (!ok) return;
            }
            body.status = st;
        }
        if (scoreChanged && v.originalStatus === 'ft') {
            const ok = await adminConfirm(
                'Изменить счёт FT-матча? Очки будут пересчитаны для всех прогнозов.'
            );
            if (!ok) return;
        }
        const kick = adminVisualKickoffFromInput($('#admin-visual-kickoff').value);
        if (kick && kick !== state.admin.visual.originalKickoff) body.kickoffLocal = kick;
        const path = state.admin.visual.isCup
            ? '/admin/cup-matches/' + encodeURIComponent(publicId)
            : '/admin/matches/' + encodeURIComponent(publicId);
        const res = await api(path, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        adminClearAppCaches();
        showToast(res.message || 'Сохранено', 'success');
        if (state.admin.visual.isCup) await adminVisualLoadCups();
        else await adminVisualLoadMatches();
        await adminVisualOpenMatch(publicId, state.admin.visual.isCup);
    }

    function clearInsightsCache() {
        Object.keys(state.apiCache).forEach((key) => {
            if (key.startsWith('/match/') && (key.endsWith('/insights') || key.endsWith('/recommendation'))) {
                delete state.apiCache[key];
            }
        });
    }

    async function refreshBettingRecommendations() {
        const btn = $('#betting-recommender-refresh');
        if (btn) {
            btn.disabled = true;
            btn.classList.add('is-loading');
        }
        showToast('Обновляю рекомендации…');
        try {
            const res = await api('/admin/betting-recommender/refresh', { method: 'POST' });
            clearInsightsCache();
            showToast(res.message || 'Рекомендации обновлены', 'success');
            if (state.selectedMatch && !$('#score-modal').classList.contains('hidden')) {
                loadScoreModalInsights(state.selectedMatch, true).catch(() => {});
            }
        } catch (e) {
            showToast(e.message || 'Не удалось обновить рекомендации', 'error');
            throw e;
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.classList.remove('is-loading');
            }
        }
    }

    async function setBettingRecommender(enabled) {
        const toggle = $('#betting-recommender-toggle');
        if (toggle) toggle.disabled = true;
        try {
            const res = await api('/profile/betting-recommender', {
                method: 'POST',
                body: JSON.stringify({ enabled })
            });
            if (state.profile) {
                state.profile.bettingRecommenderEnabled = enabled;
            }
            clearInsightsCache();
            if (res && res.message) {
                showToast(res.message);
            }
            if (state.selectedMatch && !$('#score-modal').classList.contains('hidden')) {
                if (state.selectedMatch.cup) {
                    loadCupModalTip(state.selectedMatch).catch(() => {});
                } else {
                    loadScoreModalInsights(state.selectedMatch, true).catch(() => {});
                }
            }
        } catch (e) {
            syncRecommenderToggle(state.profile && state.profile.bettingRecommenderEnabled);
            throw e;
        } finally {
            if (toggle) toggle.disabled = false;
        }
    }

    async function loadLeaderboard(weekId) {
        const path = weekId != null ? '/leaderboard?weekId=' + weekId : '/leaderboard';
        const data = await api(path);
        $('#leaderboard-title').textContent = data.title;
        const list = $('#leaderboard-list');
        list.innerHTML = '';
        if (!data.entries.length) {
            list.innerHTML = '<li class="empty-state">Нет данных</li>';
            return;
        }
        data.entries.forEach((e, i) => {
            const li = document.createElement('li');
            li.className = 'list-item leaderboard-item' + (e.ai ? ' leaderboard-item-ai' : '');
            const clickable = weekId != null;
            li.style.cursor = clickable ? 'pointer' : 'default';
            if (clickable) {
                li.addEventListener('click', () => openUserWeekReview(e.login, weekId));
            }
            const shownPoints = e.provisionalPoints != null ? e.provisionalPoints : e.points;
            const liveMeta = e.provisionalPoints != null && data.liveActive
                ? '<span class="leaderboard-live-meta">база ' + e.points
                    + ' · live ' + (e.liveDelta >= 0 ? '+' : '') + e.liveDelta + '</span>'
                : '';
            li.innerHTML =
                '<span class="rank">' + (i + 1) + '</span>' +
                '<div class="list-item-main">' +
                '<div class="list-item-title">' +
                '<span class="list-item-codes">' + escapeHtml(e.login.toUpperCase()) + '</span>' +
                liveMeta +
                '</div>' +
                '</div>' +
                '<span class="pts">' + shownPoints + '</span>';
            list.appendChild(li);
        });
    }

    async function loadTodayMatches() {
        const data = await api('/today');
        state.todayHasLive = hasLiveOrSoonMatches(data.matches) || !!data.hasLive;
        const previousScores = { ...state.todayScoresByMatchId };
        processTodayScoreUpdates(data.matches, previousScores);
        renderHomeLiveModule(data.matches);
        renderTodayMatchesList(data.matches);
        preloadLogos(data.matches);
        await refreshLeaderboardByMode();
        state.todayLoaded = true;
        scheduleTodayPolling();
    }

    async function pollTodayMatchesForUpdates() {
        const data = await api('/today');
        state.todayHasLive = hasLiveOrSoonMatches(data.matches) || !!data.hasLive;
        const previousScores = { ...state.todayScoresByMatchId };
        const scoresChanged = processTodayScoreUpdates(data.matches, previousScores);
        renderHomeLiveModule(data.matches);
        if ($('#screen-today').classList.contains('active')) {
            renderTodayMatchesList(data.matches);
            state.todayLoaded = true;
        }
        if (scoresChanged || state.todayHasLive) {
            await refreshLeaderboardByMode();
        }
        if ($('#screen-stats').classList.contains('active')) {
            await Promise.all([
                loadStandings(true),
                loadPointsChart(true)
            ]);
        }
        const predictBlock = $('#predict-matches');
        if (!predictBlock.classList.contains('hidden') && predictBlock.dataset.weekId) {
            await loadPredictMatches(parseInt(predictBlock.dataset.weekId, 10));
        }
        const myBlock = $('#my-predictions');
        if (!myBlock.classList.contains('hidden') && myBlock.dataset.weekId) {
            await loadMyPredictions(parseInt(myBlock.dataset.weekId, 10));
        }
        scheduleTodayPolling();
    }

    async function loadHomeLiveModule() {
        const data = await api('/today');
        state.todayHasLive = hasLiveOrSoonMatches(data.matches) || !!data.hasLive;
        renderHomeLiveModule(data.matches);
    }

    function scheduleTodayPolling() {
        if (state.todayPollingTimerId) {
            clearTimeout(state.todayPollingTimerId);
        }
        const delay = state.todayHasLive ? TODAY_POLL_LIVE_MS : TODAY_POLL_IDLE_MS;
        state.todayPollingTimerId = setTimeout(() => {
            pollTodayMatchesForUpdates().catch(() => scheduleTodayPolling());
        }, delay);
    }

    function startTodayPolling() {
        pollTodayMatchesForUpdates().catch(() => {});
    }

    const CHART_REVEAL_MS = 900;
    const MODAL_EXIT_MS = 200;

    function chartRevealAllowed() {
        if (state.chartRevealed) return false;
        return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function drawPointsChart(data) {
        const canvas = $('#points-chart');
        const ctx = canvas.getContext('2d');
        state.chartData = data;
        if (state.chartAnimId) {
            cancelAnimationFrame(state.chartAnimId);
            state.chartAnimId = null;
        }
        const dpr = window.devicePixelRatio || 1;
        const width = canvas.parentElement.clientWidth || 320;
        const height = 200;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.scale(dpr, dpr);

        const pad = { top: 12, right: 12, bottom: 28, left: 36 };
        const plotW = width - pad.left - pad.right;
        const plotH = height - pad.top - pad.bottom;

        ctx.clearRect(0, 0, width, height);

        if (!data.series.length || !data.weeks.length) {
            ctx.fillStyle = cssVar('--hint', '#9a8fb0');
            ctx.font = '14px sans-serif';
            ctx.fillText('Нет данных', pad.left, height / 2);
            $('#chart-legend').innerHTML = '';
            return;
        }

        if (state.chartActiveLogin && !data.series.some(s => s.login === state.chartActiveLogin)) {
            state.chartActiveLogin = null;
        }

        let maxY = Number.NEGATIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        data.series.forEach(s => {
            s.points.forEach(p => {
                if (p == null) return;
                maxY = Math.max(maxY, p);
                minY = Math.min(minY, p);
            });
        });
        if (!Number.isFinite(maxY) || !Number.isFinite(minY)) {
            ctx.fillStyle = cssVar('--hint', '#9a8fb0');
            ctx.font = '14px sans-serif';
            ctx.fillText('Нет данных', pad.left, height / 2);
            return;
        }
        minY = Math.min(minY, 0);
        maxY = Math.max(maxY, minY + 1);
        const padY = Math.max(1, (maxY - minY) * 0.06);
        const dataMin = minY;
        const dataMax = maxY + padY;

        const majorStep = niceChartStep(dataMax - dataMin, 5);
        const minorStep = majorStep >= 10 ? majorStep / 5 : (majorStep >= 5 ? 1 : majorStep);
        const axisMin = Math.floor(dataMin / majorStep) * majorStep;
        const axisMax = Math.max(axisMin + majorStep, Math.ceil(dataMax / majorStep) * majorStep);
        const yRange = axisMax - axisMin;

        const weekCount = data.weeks.length;
        const xAt = (i) => pad.left + (weekCount <= 1 ? plotW / 2 : (i / (weekCount - 1)) * plotW);
        const yAt = (v) => pad.top + plotH - ((v - axisMin) / yRange) * plotH;

        const isMajor = (tick) => Math.abs(tick / majorStep - Math.round(tick / majorStep)) < 1e-6;
        const hasActiveSeries = !!state.chartActiveLogin;

        const paint = (progress) => {
        ctx.clearRect(0, 0, width, height);
        const reach = progress * (weekCount - 1);
        for (let tick = axisMin; tick <= axisMax + 1e-6; tick += minorStep) {
            const y = yAt(tick);
            const major = isMajor(tick);
            ctx.strokeStyle = major ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(pad.left, y);
            ctx.lineTo(pad.left + plotW, y);
            ctx.stroke();
            if (!major) {
                continue;
            }
            ctx.fillStyle = cssVar('--hint', '#9a8fb0');
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(String(Math.round(tick)), pad.left - 6, y + 3);
        }

        ctx.fillStyle = cssVar('--hint', '#9a8fb0');
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        data.weeks.forEach((w, i) => {
            if (weekCount > 12 && i % 2 !== 0) return;
            ctx.fillText(String(w), xAt(i), height - 8);
        });

        const nodes = [];
        data.series.forEach((s, si) => {
            const color = CHART_COLORS[si % CHART_COLORS.length];
            const isActive = !hasActiveSeries || s.login === state.chartActiveLogin;
            ctx.strokeStyle = isActive ? color : hexToRgba(color, 0.22);
            ctx.fillStyle = isActive ? color : hexToRgba(color, 0.28);
            ctx.lineWidth = isActive ? 2.4 : 1.6;
            let started = false;
            ctx.beginPath();
            s.points.forEach((p, i) => {
                if (p == null || i > Math.ceil(reach)) {
                    started = false;
                    return;
                }
                let x = xAt(i);
                let y = yAt(p);
                if (i > reach && i > 0 && s.points[i - 1] != null) {
                    const f = reach - (i - 1);
                    x = xAt(i - 1) + (x - xAt(i - 1)) * f;
                    y = yAt(s.points[i - 1]) + (y - yAt(s.points[i - 1])) * f;
                } else if (i > reach) {
                    return;
                }
                if (!started) {
                    ctx.moveTo(x, y);
                    started = true;
                } else {
                    ctx.lineTo(x, y);
                }
            });
            ctx.stroke();
            s.points.forEach((p, i) => {
                if (p == null || i > reach + 1e-6) return;
                const x = xAt(i);
                const y = yAt(p);
                ctx.beginPath();
                ctx.arc(x, y, isActive ? 3.4 : 2.6, 0, Math.PI * 2);
                ctx.fill();
                nodes.push({
                    x: x,
                    y: y,
                    login: s.login,
                    week: data.weeks[i],
                    points: p,
                    color: color
                });
            });
        });
        state.chartNodes = nodes;
        };

        if (chartRevealAllowed() && weekCount > 1) {
            state.chartRevealStart = performance.now();
        }
        state.chartRevealed = true;
        const revealStart = state.chartRevealStart;
        if (revealStart != null && performance.now() - revealStart < CHART_REVEAL_MS) {
            const step = (now) => {
                const t = Math.min(1, (now - revealStart) / CHART_REVEAL_MS);
                paint(t);
                state.chartAnimId = t < 1 ? requestAnimationFrame(step) : null;
            };
            step(performance.now());
        } else {
            paint(1);
        }

        const legend = $('#chart-legend');
        legend.innerHTML = '';
        data.series.forEach((s, si) => {
            const li = document.createElement('li');
            const isActive = !hasActiveSeries || s.login === state.chartActiveLogin;
            li.className = isActive ? 'active' : 'muted';
            li.innerHTML =
                '<span class="dot" style="background:' + CHART_COLORS[si % CHART_COLORS.length] + '"></span>' +
                escapeHtml(s.login.toUpperCase());
            li.addEventListener('click', () => {
                state.chartActiveLogin = (state.chartActiveLogin === s.login) ? null : s.login;
                hideChartTooltip();
                drawPointsChart(state.chartData);
            });
            legend.appendChild(li);
        });

        canvas.onclick = (e) => {
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const nearest = findNearestChartNode(x, y);
            if (!nearest) {
                hideChartTooltip();
                return;
            }
            showChartTooltip(nearest, width);
        };
        state.chartLoaded = true;
    }

    function findNearestChartNode(x, y) {
        let nearest = null;
        let bestDistSq = Number.POSITIVE_INFINITY;
        state.chartNodes.forEach(n => {
            if (state.chartActiveLogin && n.login !== state.chartActiveLogin) return;
            const dx = n.x - x;
            const dy = n.y - y;
            const distSq = dx * dx + dy * dy;
            if (distSq < bestDistSq) {
                bestDistSq = distSq;
                nearest = n;
            }
        });
        return bestDistSq <= 196 ? nearest : null;
    }

    function hideChartTooltip() {
        const tooltip = $('#chart-tooltip');
        if (tooltip) {
            tooltip.classList.remove('visible');
        }
    }

    function showChartTooltip(node, chartWidth) {
        const wrap = $('.chart-wrap');
        if (!wrap) return;
        let tooltip = $('#chart-tooltip');
        if (!tooltip) {
            tooltip = document.createElement('div');
            tooltip.id = 'chart-tooltip';
            tooltip.className = 'chart-tooltip';
            wrap.appendChild(tooltip);
        }
        tooltip.textContent = node.login.toUpperCase() + ' · нед. ' + node.week + ': ' + node.points;
        tooltip.style.borderColor = node.color;
        tooltip.classList.add('visible');
        const tooltipWidth = Math.min(180, chartWidth - 12);
        tooltip.style.maxWidth = tooltipWidth + 'px';
        const actualWidth = tooltip.offsetWidth || 140;
        const top = Math.max(6, node.y - 34);
        const left = Math.min(Math.max(6, node.x - Math.round(actualWidth / 2)), chartWidth - actualWidth - 6);
        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';
    }

    async function loadPointsChart(forceFresh = false) {
        if (forceFresh) {
            cacheDrop('/chart');
        }
        const data = forceFresh ? await api('/chart') : await apiCached('/chart');
        drawPointsChart(data);
    }

    async function loadStandings(forceFresh = false) {
        if (forceFresh) {
            cacheDrop('/standings');
        }
        const rows = forceFresh ? await api('/standings') : await apiCached('/standings');
        preloadLogos(rows);
        const tbody = $('#standings-body');
        tbody.innerHTML = '';
        rows.forEach(r => {
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            if (r.liveScore) {
                tr.classList.add('is-live');
            }
            const delta = Number(r.placeDelta || 0);
            let deltaHtml = '<span class="standings-delta-slot"><span class="standings-delta flat" aria-hidden="true"></span></span>';
            if (delta > 0) {
                deltaHtml = '<span class="standings-delta-slot"><span class="standings-delta up" title="+' + delta + '" aria-label="поднялись на ' + delta + '"></span></span>';
            } else if (delta < 0) {
                deltaHtml = '<span class="standings-delta-slot"><span class="standings-delta down" title="' + delta + '" aria-label="опустились на ' + Math.abs(delta) + '"></span></span>';
            }
            let livePill = '';
            if (r.liveScore) {
                const resultClass = r.liveResult === 'W' ? 'win' : (r.liveResult === 'L' ? 'lose' : 'draw');
                livePill = '<span class="standings-live-pill ' + resultClass + '">'
                    + escapeHtml(String(r.liveScore).replace(/[-–]/g, ':'))
                    + '</span>';
            }
            tr.innerHTML =
                '<td class="standings-place"><span class="standings-place-inner">' + deltaHtml
                + '<span class="standings-place-num">' + r.place + '</span></span></td>' +
                '<td class="standings-club"><span class="club-cell">' +
                '<img class="club-logo" src="' + escapeHtml(r.logo) + '" alt="' + escapeHtml(r.code) + '" onerror="this.style.visibility=\'hidden\'">' +
                '<strong>' + escapeHtml(r.code) + '</strong>' +
                livePill +
                '</span></td>' +
                '<td>' + r.played + '</td>' +
                '<td>' + r.won + '</td>' +
                '<td>' + r.drawn + '</td>' +
                '<td>' + r.goalsFor + '</td>' +
                '<td>' + r.goalsAgainst + '</td>' +
                '<td>' + r.points + '</td>';
            tr.addEventListener('click', () => openTeamModal(r.code));
            tbody.appendChild(tr);
        });
    }

    async function loadWeeksGrid(containerId, onSelect) {
        const weeks = await api('/weeks');
        const container = $(containerId);
        container.innerHTML = '';
        try {
            const cups = await api('/cups');
            const anyPred = (cups || []).some(c => c.hasPredictions);
            const cupBtn = document.createElement('button');
            cupBtn.type = 'button';
            cupBtn.className = 'week-btn week-btn-cups' + (anyPred ? ' has-predictions' : '');
            cupBtn.textContent = 'Кубки';
            cupBtn.addEventListener('click', () => {
                if (containerId === '#predict-weeks') showPredictCups(cups || []);
                else showMyCups(cups || []);
            });
            container.appendChild(cupBtn);
        } catch (_) {
            /* cups optional if API unavailable */
        }
        weeks.forEach(w => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'week-btn' + (w.hasPredictions ? ' has-predictions' : '');
            btn.textContent = w.id;
            btn.addEventListener('click', () => onSelect(w.id));
            container.appendChild(btn);
        });
    }

    async function loadPredictMatches(weekId, animate) {
        const matches = await api('/weeks/' + weekId + '/matches');
        preloadLogos(matches);
        $('#predict-week-title').textContent = weekId + ' тур';
        const list = $('#predict-match-list');
        list.innerHTML = '';
        const ordered = sortMatchesByKickoff(matches);
        if (!ordered.length) {
            list.innerHTML = '<li class="empty-state">Матчей нет</li>';
            return;
        }
        ordered.forEach(m => list.appendChild(renderMatchItem(m, openScoreModal)));
        if (animate) playEntrance(list);
    }

    async function loadMyPredictions(weekId, animate) {
        await loadWeekReview(weekId, animate);
    }

    async function loadWeekReview(weekId, animate) {
        const card = $('#my-review-card');
        const list = $('#my-review-list');
        const title = $('#my-review-title');
        if (!card || !list) return;
        try {
            const data = await api('/weeks/' + weekId + '/review');
            card.classList.remove('hidden');
            title.textContent = 'Разбор тура · ' + data.totalPoints + ' очк.';
            list.innerHTML = '';
            if (!data.items.length) {
                list.innerHTML = '<li class="empty-state">Нет матчей</li>';
                return;
            }
            data.items.forEach((item) => list.appendChild(renderWeekReviewItem(item)));
            if (animate) playEntrance(list);
        } catch (_) {
            card.classList.add('hidden');
        }
    }

    function renderWeekReviewItem(item) {
        const li = document.createElement('li');
        li.className = 'list-item review-item';
        li.style.cursor = 'default';
        const actual = (item.homeScore ?? '-') + ':' + (item.awayScore ?? '-');
        const pred = item.hasPrediction
            ? ((item.predictHome ?? '-') + ':' + (item.predictAway ?? '-'))
            : '—';
        const pts = item.points == null ? '—' : String(item.points);
        const ai = (item.recommendedHome != null && item.recommendedAway != null)
            ? (' · AI ' + item.recommendedHome + ':' + item.recommendedAway)
            : '';
        li.innerHTML =
            '<div class="list-item-main">' +
            '<div class="list-item-title">' + escapeHtml(item.homeCode) + ' — ' + escapeHtml(item.awayCode) + '</div>' +
            '<div class="list-item-sub">факт ' + actual + ' · прогноз ' + pred + ai + '</div>' +
            '</div>' +
            '<span class="pts">' + pts + '</span>';
        return li;
    }

    function openUserWeekReview(login, weekId) {
        state.weekReviewModalOpened = true;
        $('#week-review-modal-title').textContent = login + ' · ' + weekId + ' тур';
        const list = $('#week-review-modal-list');
        list.innerHTML = '<li class="empty-state">Загрузка…</li>';
        $('#week-review-modal').classList.remove('hidden');
        tg.BackButton.show();
        api('/weeks/' + weekId + '/review?login=' + encodeURIComponent(login))
            .then((data) => {
                $('#week-review-modal-title').textContent =
                    login + ' · ' + weekId + ' тур · ' + data.totalPoints + ' очк.';
                list.innerHTML = '';
                if (!data.items.length) {
                    list.innerHTML = '<li class="empty-state">Нет матчей</li>';
                    return;
                }
                data.items.forEach((item) => list.appendChild(renderWeekReviewItem(item)));
            })
            .catch((e) => {
                list.innerHTML = '<li class="empty-state">' + escapeHtml(e.message || 'Ошибка загрузки') + '</li>';
            });
    }

    function closeWeekReviewModal() {
        hideModal($('#week-review-modal'));
        state.weekReviewModalOpened = false;
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    function openScoreModal(match) {
        closeLiveMatchModal(false);
        closeAiModal(false);
        stopLiveMatchModalPolling();
        state.selectedMatch = match;
        state.recommendationDetailsOpen = false;
        state.currentRecommendation = null;
        renderH2hList('#modal-h2h-content', []);
        renderTeamFormDots('#modal-home-form', match.homeCode, []);
        renderTeamFormDots('#modal-away-form', match.awayCode, []);
        renderModalNews([]);
        renderModalPrematch([], [], [], match);
        renderModalRecommendation(null);
        $('#score-grid').classList.remove('hidden');
        $('#modal-h2h-section').classList.remove('hidden');
        $('#modal-news-section').classList.remove('hidden');
        setModalCenterRegular(match);
        $('#modal-home-code').textContent = match.homeCode || 'HOME';
        $('#modal-away-code').textContent = match.awayCode || 'AWAY';
        setLogoSrc($('#modal-home-logo'), match.homeLogo || '');
        setLogoSrc($('#modal-away-logo'), match.awayLogo || '');
        const oddsBlock = $('#modal-odds');
        if (match.oddHome != null && match.oddDraw != null && match.oddAway != null) {
            $('#odd-home').textContent = Number(match.oddHome).toFixed(2);
            $('#odd-draw').textContent = Number(match.oddDraw).toFixed(2);
            $('#odd-away').textContent = Number(match.oddAway).toFixed(2);
            oddsBlock.classList.remove('hidden');
        } else {
            oddsBlock.classList.add('hidden');
        }
        const grid = $('#score-grid');
        grid.innerHTML = '';
        const deleteBtn = $('#modal-delete');

        if (!match.canPredict) {
            deleteBtn.classList.add('hidden');
            grid.innerHTML = '<p class="empty-state">Прогноз недоступен</p>';
            $('#score-modal').classList.remove('hidden');
            if (!match.cup) {
                loadScoreModalH2h(match).catch(() => {});
                loadScoreModalInsights(match).catch(() => {});
            } else {
                $('#modal-h2h-section').classList.add('hidden');
                $('#modal-news-section').classList.add('hidden');
                renderModalPrematch([], [], [], match);
                loadCupModalTip(match).catch(() => {});
            }
            return;
        }

        deleteBtn.classList.toggle('hidden', !match.hasPrediction);

        renderScoreGrid(grid, match.predictHome, match.predictAway, (h, a) => savePrediction(match, h, a));
        $('#score-modal').classList.remove('hidden');
        tg.BackButton.show();
        if (!match.cup) {
            loadScoreModalH2h(match).catch(() => {});
            loadScoreModalInsights(match).catch(() => {});
        } else {
            $('#modal-h2h-section').classList.add('hidden');
            $('#modal-news-section').classList.add('hidden');
            renderModalPrematch([], [], [], match);
            loadCupModalTip(match).catch(() => {});
        }
    }

    async function loadCupModalTip(match) {
        const section = $('#modal-recommendation-section');
        if (!section) return;
        state.currentRecommendation = null;
        section.classList.add('hidden');
        if (!(state.profile && state.profile.bettingRecommenderEnabled)) return;
        const cupMatchId = match.cupMatchId || match.publicId;
        const modalMatchId = match.publicId;
        const tip = await api('/cups/match/' + encodeURIComponent(cupMatchId) + '/tip');
        if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) return;
        if (!(state.profile && state.profile.bettingRecommenderEnabled) || !tip.available) {
            section.classList.add('hidden');
            return;
        }
        $('#modal-recommendation-score').textContent = tip.recommendedHome + ':' + tip.recommendedAway;
        const pct = (v) => Math.round(Number(v) * 100) + '%';
        $('#modal-recommendation-summary').textContent = 'П1 ' + pct(tip.pHome) + ' · X ' + pct(tip.pDraw)
            + ' · П2 ' + pct(tip.pAway) + ' · ожидаемые очки ' + Number(tip.expectedPoints).toFixed(2)
            + (tip.formApplied ? ' · с учётом формы' : '');
        section.classList.remove('hidden');
    }

    function isLiveModalOpen() {
        const modal = $('#live-modal');
        return !!(modal && !modal.classList.contains('hidden'));
    }

    function openLiveMatchModal(match) {
        closeScoreModal(false);
        stopLiveMatchModalPolling();
        hideLivePitchStatsOverlay(false);
        state.lastLiveEvents = [];
        state.selectedPitchEventKey = null;
        state.lastSeenLatestPitchEventKey = null;
        resetLivePitchMarker();
        state.selectedMatch = match;
        setLiveModalHeader(match);
        renderLiveMatchDetailsPlaceholder(match);
        $('#live-modal').classList.remove('hidden');
        tg.BackButton.show();
        loadLiveMatchDetails(match).catch(() => {});
        scheduleLiveMatchModalPolling();
    }

    function setModalCenterRegular(match) {
        const center = $('#modal-center-main');
        if (center) {
            center.textContent = 'VS';
        }
        $('#modal-kickoff').textContent = match.kickoff || '';
    }

    function setLiveModalHeader(match) {
        $('#live-modal-home-code').textContent = match.homeCode || 'HOME';
        $('#live-modal-away-code').textContent = match.awayCode || 'AWAY';
        setLogoSrc($('#live-modal-home-logo'), match.homeLogo || '');
        setLogoSrc($('#live-modal-away-logo'), match.awayLogo || '');
        const center = $('#live-modal-center-main');
        const hasScore = match.homeScore != null && match.awayScore != null;
        if (center) {
            center.textContent = hasScore ? (match.homeScore + ':' + match.awayScore) : 'LIVE';
        }
        const clock = $('#live-modal-clock');
        if (clock) {
            const clockText = ((match.status || '').trim()) || (match.kickoff || '');
            clock.textContent = match.scoreNote ? clockText + ' · ' + match.scoreNote : clockText;
        }
    }

    function renderLiveMatchDetailsPlaceholder(match) {
        $('#modal-live-events').innerHTML = '<p class="empty-state">Загрузка…</p>';
        state.lastLiveEvents = [];
        state.selectedPitchEventKey = null;
        state.lastSeenLatestPitchEventKey = null;
        state.homeFormation = null;
        state.awayFormation = null;
        state.formationSide = 'home';
        updateFormationTabs(match, null, null);
        renderFormationPitch(null);
        renderLivePitchStats([], match);
        resetLivePitchMarker();
    }

    async function loadLiveMatchDetails(match) {
        const modalMatchId = match.publicId;
        const liveUrl = match.cup
            ? ('/cups/match/' + encodeURIComponent(match.cupMatchId || match.publicId) + '/live-details')
            : ('/match/' + encodeURIComponent(match.homeCode) + '/' + encodeURIComponent(match.awayCode) + '/live-details');
        const data = await api(liveUrl);
        if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) {
            return;
        }
        if (!data.live) {
            renderFormationPitch(null);
            $('#modal-live-events').innerHTML = '<p class="empty-state">Матч уже не в live</p>';
            resetLivePitchMarker();
            stopLiveMatchModalPolling();
            return;
        }
        if (data.homeScore != null || data.awayScore != null || data.status) {
            state.selectedMatch = Object.assign({}, state.selectedMatch, {
                homeScore: data.homeScore != null ? data.homeScore : state.selectedMatch.homeScore,
                awayScore: data.awayScore != null ? data.awayScore : state.selectedMatch.awayScore,
                status: data.status || state.selectedMatch.status,
                scoreNote: data.scoreNote || state.selectedMatch.scoreNote || null
            });
            setLiveModalHeader(state.selectedMatch);
            syncTodayMatchScores(state.selectedMatch);
        }
        state.homeFormation = data.homeFormation || null;
        state.awayFormation = data.awayFormation || null;
        if (!state.homeFormation && !state.awayFormation) {
            state.homeFormation = fallbackFormationFromLineup('home', match.homeCode, data.homeLineup || []);
            state.awayFormation = fallbackFormationFromLineup('away', match.awayCode, data.awayLineup || []);
        }
        updateFormationTabs(match, state.homeFormation, state.awayFormation);
        const active = state.formationSide === 'away' ? state.awayFormation : state.homeFormation;
        if (!active && state.awayFormation) state.formationSide = 'away';
        if (!active && state.homeFormation) state.formationSide = 'home';
        renderActiveFormation();
        state.livePitchHomeColor = data.homeColor || '#ffffff';
        state.livePitchAwayColor = data.awayColor || '#ffffff';
        renderLiveEvents(data.events || [], state.selectedMatch);
        renderLivePitchStats(data.matchStats || [], state.selectedMatch);
    }

    function updateFormationTabs(match, homeFormation, awayFormation) {
        const homeTab = $('#formation-tab-home');
        const awayTab = $('#formation-tab-away');
        if (!homeTab || !awayTab) return;
        const homeLabel = (homeFormation && homeFormation.formation)
            ? ((match?.homeCode || 'HOME') + ' · ' + homeFormation.formation)
            : (match?.homeCode || 'HOME');
        const awayLabel = (awayFormation && awayFormation.formation)
            ? ((match?.awayCode || 'AWAY') + ' · ' + awayFormation.formation)
            : (match?.awayCode || 'AWAY');
        homeTab.textContent = homeLabel;
        awayTab.textContent = awayLabel;
        homeTab.classList.toggle('active', state.formationSide === 'home');
        awayTab.classList.toggle('active', state.formationSide === 'away');
        homeTab.disabled = !homeFormation;
        awayTab.disabled = !awayFormation;
    }

    function renderActiveFormation() {
        const match = state.selectedMatch;
        updateFormationTabs(match, state.homeFormation, state.awayFormation);
        const formation = state.formationSide === 'away' ? state.awayFormation : state.homeFormation;
        renderFormationPitch(formation);
    }

    function setFormationLineupVisible(hasPitch, hasBench) {
        const lineup = $('#formation-lineup');
        const empty = $('#formation-empty');
        if (lineup) {
            lineup.classList.toggle('hidden', !hasPitch);
            lineup.classList.toggle('has-bench', !!hasBench);
        }
        if (empty) empty.classList.toggle('hidden', hasPitch);
    }

    function renderFormationBench(formation) {
        const benchEl = $('#formation-bench');
        if (!benchEl) return false;
        benchEl.innerHTML = '';
        if (!formation || !formation.bench || !formation.bench.length) {
            benchEl.classList.add('hidden');
            return false;
        }
        const unused = formation.bench.filter((p) => !p.subbedIn);
        if (!unused.length) {
            benchEl.classList.add('hidden');
            return false;
        }
        benchEl.classList.remove('hidden');
        const list = document.createElement('ul');
        list.className = 'formation-bench-list';
        unused.forEach((player) => {
            const label = formatBenchLabel(player);
            if (!label) return;
            const item = document.createElement('li');
            item.className = 'formation-bench-item';
            item.textContent = label;
            list.appendChild(item);
        });
        if (!list.childElementCount) {
            benchEl.classList.add('hidden');
            return false;
        }
        benchEl.appendChild(list);
        return true;
    }

    function renderFormationPitch(formation) {
        const pitch = $('#formation-pitch');
        if (!pitch) return;
        pitch.innerHTML = '';
        const rows = buildFormationRows(formation);
        if (!rows.length) {
            pitch.classList.add('hidden');
            setFormationLineupVisible(false, false);
            return;
        }
        pitch.classList.remove('hidden');
        const kitColor = normalizeKitColor(formation.kitColor);
        const kitAlternateColor = normalizeKitColor(formation.kitAlternateColor);
        rows.forEach((row) => {
            const rowEl = document.createElement('div');
            rowEl.className = 'formation-row';
            row.forEach((slot) => rowEl.appendChild(createFormationPlayerButton(slot, kitColor, kitAlternateColor)));
            pitch.appendChild(rowEl);
        });
        setFormationLineupVisible(true, renderFormationBench(formation));
    }

    function createFormationPlayerButton(slot, kitColor, kitAlternateColor) {
        const player = slot.player;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'formation-player' +
            (slot.subbedOutOnly ? ' subbed-out' : '') +
            (slot.isSubstitution ? ' is-substitute-in' : '');
        const isGk = slot.formationPlace === 1 || /^G/i.test(player.position || '');
        const shirt = jerseySvg({ body: kitColor, trim: kitAlternateColor, number: formationJerseyNumber(player), isGk: isGk });
        const badges = [];
        if ((player.goals || 0) > 0) {
            badges.push('<span class="formation-badge">⚽' + player.goals + '</span>');
        }
        if ((player.assists || 0) > 0) {
            badges.push('<span class="formation-badge">🅐' + player.assists + '</span>');
        }
        if ((player.yellowCards || 0) > 0) {
            badges.push('<span class="formation-badge">🟨</span>');
        }
        if ((player.redCards || 0) > 0) {
            badges.push('<span class="formation-badge">🟥</span>');
        }
        const subIcon = slot.isSubstitution
            ? '<span class="formation-sub-icon" title="Замена">↕</span>'
            : '';
        btn.innerHTML =
            (badges.length ? '<div class="formation-badges">' + badges.join('') + '</div>' : '') +
            subIcon +
            '<span class="formation-jersey formation-jersey-shirt' + (isGk ? ' is-gk' : '') + '">' + shirt + '</span>' +
            '<span class="formation-player-name">' + escapeHtml(formationPlayerLabel(player) || '?') + '</span>';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            openPlayerModal(player, kitColor, kitAlternateColor);
        });
        return btn;
    }

    function openPlayerModal(player, kitColor, kitAlternateColor) {
        const modal = $('#player-modal');
        if (!modal || !player) return;
        $('#player-modal-title').textContent = player.name || player.shortName || 'Игрок';
        $('#player-modal-sub').textContent =
            (player.positionName || player.position || '') +
            (player.number ? ' · ' + player.number : '');
        const jersey = $('#player-modal-jersey');
        if (jersey) {
            const isGk = /^G/i.test(player.position || '') || player.formationPlace === 1;
            jersey.innerHTML = jerseySvg({ body: kitColor, trim: kitAlternateColor, number: player.number || '', isGk: isGk });
            jersey.style.backgroundImage = '';
            jersey.style.backgroundColor = '';
            jersey.style.color = '';
            jersey.classList.remove('has-image');
            jersey.classList.toggle('is-gk', isGk);
        }
        const badges = $('#player-modal-badges');
        if (badges) {
            const chips = [];
            if ((player.goals || 0) > 0) chips.push('<span class="player-modal-chip">Голы: ' + player.goals + '</span>');
            if ((player.assists || 0) > 0) chips.push('<span class="player-modal-chip">Ассисты: ' + player.assists + '</span>');
            if (player.subbedOut) {
                chips.push('<span class="player-modal-chip">Заменён' +
                    (player.subPartnerName ? ': ' + escapeHtml(player.subPartnerName) : '') + '</span>');
            }
            if (player.subbedIn) {
                chips.push('<span class="player-modal-chip">Вышел на замену' +
                    (player.subPartnerName ? ' · ' + escapeHtml(player.subPartnerName) : '') + '</span>');
            }
            badges.innerHTML = chips.join('');
        }
        const statsBox = $('#player-modal-stats');
        if (statsBox) {
            const stats = (player.stats || []).slice();
            const byName = new Map(stats.map((s) => [s.name, s]));
            const ordered = [];
            PLAYER_STAT_PRIORITY.forEach((name) => {
                const s = byName.get(name);
                if (s && s.value != null && s.value !== '' && s.value !== '0') {
                    ordered.push(s);
                    byName.delete(name);
                }
            });
            // also show zeros for key attacking/gk stats if present
            ['totalGoals', 'goalAssists', 'saves', 'goalsConceded'].forEach((name) => {
                const s = byName.get(name);
                if (s) {
                    ordered.push(s);
                    byName.delete(name);
                }
            });
            byName.forEach((s) => {
                if (s.value && s.value !== '0') ordered.push(s);
            });
            if (!ordered.length) {
                statsBox.innerHTML = '<p class="empty-state">Нет статистики</p>';
            } else {
                statsBox.innerHTML = ordered.map((s) => {
                    const label = PLAYER_STAT_LABELS_RU[s.name] || s.label || s.abbreviation || s.name;
                    return '<div class="player-modal-stat-label">' + escapeHtml(label) + '</div>' +
                        '<div class="player-modal-stat-value">' + escapeHtml(s.value) + '</div>';
                }).join('');
            }
        }
        modal.classList.remove('hidden');
    }

    function closePlayerModal() {
        hideModal($('#player-modal'));
    }

    function syncTodayMatchScores(match) {
        if (!match || match.publicId == null) return;
        if (match.homeScore == null || match.awayScore == null) return;
        if (isNotStartedStatus(match.status)) return;
        state.todayScoresByMatchId[match.publicId] = match.homeScore + ':' + match.awayScore;
    }

    function renderLivePitchStats(stats, match) {
        const overlay = $('#live-pitch-stats-overlay');
        const body = $('#live-pitch-stats-body');
        if (!overlay || !body) return;
        const homeCodeEl = $('#live-pitch-stats-home-code');
        const awayCodeEl = $('#live-pitch-stats-away-code');
        const homeLogoEl = $('#live-pitch-stats-home-logo');
        const awayLogoEl = $('#live-pitch-stats-away-logo');
        if (homeCodeEl) homeCodeEl.textContent = match?.homeCode || 'HOME';
        if (awayCodeEl) awayCodeEl.textContent = match?.awayCode || 'AWAY';
        if (homeLogoEl) {
            homeLogoEl.src = match?.homeLogo || '';
            homeLogoEl.onerror = () => { homeLogoEl.style.visibility = 'hidden'; };
            homeLogoEl.style.visibility = 'visible';
        }
        if (awayLogoEl) {
            awayLogoEl.src = match?.awayLogo || '';
            awayLogoEl.onerror = () => { awayLogoEl.style.visibility = 'hidden'; };
            awayLogoEl.style.visibility = 'visible';
        }
        if (!stats.length) {
            body.innerHTML = '<div class="live-pitch-stats-row"><span class="home">—</span><span class="label">нет данных</span><span class="away">—</span></div>';
        } else {
            body.innerHTML = '';
            stats.forEach((item) => {
                const row = document.createElement('div');
                row.className = 'live-pitch-stats-row';
                row.innerHTML =
                    '<span class="home">' + escapeHtml(item.homeValue ?? '—') + '</span>' +
                    '<span class="label">' + escapeHtml(item.label) + '</span>' +
                    '<span class="away">' + escapeHtml(item.awayValue ?? '—') + '</span>';
                body.appendChild(row);
            });
        }
        if (state.livePitchStatsOpened) {
            overlay.classList.remove('hidden');
        } else {
            overlay.classList.add('hidden');
        }
    }

    function showLivePitchStatsOverlay() {
        const overlay = $('#live-pitch-stats-overlay');
        if (!overlay) return;
        state.livePitchStatsOpened = true;
        overlay.classList.remove('hidden');
        const hint = $('#live-pitch-stats-hint');
        if (hint) hint.classList.add('hidden');
        resetLivePitchMarker();
    }

    function hideLivePitchStatsOverlay(restoreMarker) {
        state.livePitchStatsOpened = false;
        const overlay = $('#live-pitch-stats-overlay');
        if (overlay) {
            overlay.classList.add('hidden');
        }
        const hint = $('#live-pitch-stats-hint');
        if (hint && isLiveModalOpen()) {
            hint.classList.remove('hidden');
        }
        if (restoreMarker !== false && isLiveModalOpen()) {
            applyLivePitchMarkerFromEvents(state.lastLiveEvents, state.selectedMatch);
        }
    }

    function scheduleLiveMatchModalPolling() {
        stopLiveMatchModalPolling();
        state.liveModalPollingTimerId = setTimeout(async () => {
            const active = state.selectedMatch && isLiveModalOpen();
            if (!active) {
                stopLiveMatchModalPolling();
                return;
            }
            try {
                await loadLiveMatchDetails(state.selectedMatch);
            } catch (_) {
                reportClientLog('WARN', 'live.poll.failed', 'live-details request failed');
            }
            scheduleLiveMatchModalPolling();
        }, LIVE_MODAL_POLL_MS);
    }

    function stopLiveMatchModalPolling() {
        if (!state.liveModalPollingTimerId) return;
        clearTimeout(state.liveModalPollingTimerId);
        state.liveModalPollingTimerId = null;
    }

    function resolveEventTeamColor(match, event) {
        return resolveEventTeamSide(match, event) === 'away'
            ? (state.livePitchAwayColor || '#ffffff')
            : (state.livePitchHomeColor || '#ffffff');
    }

    function resolveOppositeTeamColor(match, event) {
        return resolveEventTeamSide(match, event) === 'away'
            ? (state.livePitchHomeColor || '#ffffff')
            : (state.livePitchAwayColor || '#ffffff');
    }

    function pitchEventLabel(event) {
        const minute = event.minute || 'live';
        const typeLabel = prettyLiveEventType(event.type);
        const player = pitchPlayerLabel(event);
        if (player) {
            return (minute + ' ' + player + ' · ' + typeLabel).trim();
        }
        return (minute + ' ' + typeLabel).trim();
    }

    function syncLatestPitchEvent(events) {
        const latest = findLatestPitchEvent(events);
        const latestKey = latest ? livePitchEventKey(latest) : null;
        if (latestKey && latestKey !== state.lastSeenLatestPitchEventKey) {
            state.selectedPitchEventKey = null;
        }
        if (latestKey) {
            state.lastSeenLatestPitchEventKey = latestKey;
        }
        return latest;
    }

    function shouldShowLivePitchMarker(match, events) {
        // Stats overlay still blocks the marker entirely.
        if (state.livePitchStatsOpened) return false;
        return true;
    }

    function applyLivePitchMarkerFromEvents(events, match) {
        state.lastLiveEvents = events || [];
        if (!shouldShowLivePitchMarker(match, state.lastLiveEvents)) {
            resetLivePitchMarker();
            return;
        }
        const latest = syncLatestPitchEvent(state.lastLiveEvents);
        let target = null;
        if (state.selectedPitchEventKey) {
            target = state.lastLiveEvents.find((e) => livePitchEventKey(e) === state.selectedPitchEventKey);
            if (!target) {
                state.selectedPitchEventKey = null;
            }
        }
        if (!target) {
            if (isMatchHalftimeBreak(match, state.lastLiveEvents)) {
                resetLivePitchMarker();
                return;
            }
            target = latest;
        }
        if (target && Number.isFinite(target.fieldX) && Number.isFinite(target.fieldY)) {
            applyLivePitchMarker(target, match);
        } else {
            resetLivePitchMarker();
        }
    }

    function applyLivePitchMarker(event, match) {
        if (!event || !Number.isFinite(event.fieldX) || !Number.isFinite(event.fieldY)) {
            resetLivePitchMarker();
            return;
        }
        const mapped = mapEventToPitchCoords(event, match);
        const teamColor = resolveEventTeamColor(match, event);
        updateLivePitchMarker(mapped, match, teamColor, pitchEventLabel(event));
    }

    function updateLivePitchMarker(event, match, teamColor, label) {
        const marker = $('#live-pitch-marker');
        const midMarker = $('#live-pitch-mid-marker');
        const shotLine = $('#live-pitch-shot-line');
        const shotLine2 = $('#live-pitch-shot-line-2');
        if (!marker) return;

        const pitch = $('#modal-live-pitch');
        const offsidePoints = isOffsideEventType(event.type) ? resolveOffsidePoints(event) : null;

        let markerX;
        let markerY;
        let mid = null;
        let end = null;
        let trajectoryStyle = null;
        let midColor = resolveOppositeTeamColor(match, event);

        if (offsidePoints) {
            markerX = clamp(offsidePoints.player.x, 0, 100);
            markerY = clamp(offsidePoints.player.y, 0, 100);
            mid = {
                x: clamp(offsidePoints.line.x, 0, 100),
                y: clamp(offsidePoints.line.y, 0, 100)
            };
            end = { x: markerX, y: markerY };
            trajectoryStyle = 'dashed';
            midColor = teamColor;
        } else {
            markerX = clamp(event.fieldX, 0, 100);
            markerY = clamp(event.fieldY, 0, 100);
            const showShotTrail = isShotEventType(event.type);
            const points = showShotTrail ? resolveShotPoints(event) : null;
            trajectoryStyle = showShotTrail ? shotTrajectoryStyle(event.type) : null;
            mid = points && points.mid
                ? { x: clamp(points.mid.x, 0, 100), y: clamp(points.mid.y, 0, 100) }
                : null;
            end = points && points.end
                ? { x: clamp(points.end.x, 0, 100), y: clamp(points.end.y, 0, 100) }
                : null;
        }

        marker.style.left = markerX + '%';
        marker.style.top = markerY + '%';

        const dot = marker.querySelector('.live-pitch-dot');
        if (dot) {
            dot.style.background = teamColor || '#ffffff';
            dot.style.boxShadow = '0 0 0 2px rgba(0, 0, 0, 0.35), 0 0 8px ' + (teamColor || '#ffffff') + '88';
        }

        const labelEl = $('#live-pitch-marker-label');
        if (labelEl) {
            labelEl.textContent = label || 'live';
        }
        positionLivePitchBadge(marker, pitch, markerX, markerY);
        marker.classList.remove('hidden');

        const lineStartX = offsidePoints ? mid.x : markerX;
        const lineStartY = offsidePoints ? mid.y : markerY;

        if (shotLine) {
            if (end && trajectoryStyle) {
                shotLine.setAttribute('x1', String(lineStartX));
                shotLine.setAttribute('y1', String(lineStartY));
                shotLine.setAttribute('x2', String(end.x));
                shotLine.setAttribute('y2', String(end.y));
                shotLine.style.stroke = 'rgba(18, 20, 24, 0.88)';
                shotLine.classList.remove('hidden', 'is-solid', 'is-dashed');
                shotLine.classList.add(trajectoryStyle === 'dashed' ? 'is-dashed' : 'is-solid');
            } else {
                shotLine.classList.add('hidden');
            }
        }

        if (shotLine2) shotLine2.classList.add('hidden');

        if (midMarker) {
            const midDot = midMarker.querySelector('.live-pitch-mid-dot');
            if (mid) {
                midMarker.style.left = mid.x + '%';
                midMarker.style.top = mid.y + '%';
                if (midDot) {
                    midDot.style.background = midColor || 'rgba(255, 255, 255, 0.92)';
                    midDot.style.boxShadow = '0 0 0 2px rgba(0, 0, 0, 0.35)';
                }
                midMarker.classList.remove('hidden');
            } else {
                midMarker.classList.add('hidden');
                if (midDot) {
                    midDot.style.background = '';
                    midDot.style.boxShadow = '';
                }
            }
        }
    }

    function resetLivePitchMarker() {
        const marker = $('#live-pitch-marker');
        const midMarker = $('#live-pitch-mid-marker');
        const shotLine = $('#live-pitch-shot-line');
        const shotLine2 = $('#live-pitch-shot-line-2');
        if (marker) {
            marker.classList.add('hidden');
            const meta = marker.querySelector('.live-pitch-marker-meta');
            if (meta) {
                meta.style.left = '';
                meta.style.right = '';
                meta.style.top = '';
                meta.style.bottom = '';
                meta.style.transform = '';
            }
            const dot = marker.querySelector('.live-pitch-dot');
            if (dot) {
                dot.style.background = '';
                dot.style.boxShadow = '';
            }
        }
        if (midMarker) {
            midMarker.classList.add('hidden');
            const midDot = midMarker.querySelector('.live-pitch-mid-dot');
            if (midDot) {
                midDot.style.background = '';
                midDot.style.boxShadow = '';
            }
        }
        if (shotLine) shotLine.classList.add('hidden');
        if (shotLine2) shotLine2.classList.add('hidden');
    }

    function renderLiveEvents(events, match) {
        const container = $('#modal-live-events');
        if (!container) return;
        if (!events.length) {
            container.innerHTML = '<p class="empty-state">Событий пока нет</p>';
            state.lastLiveEvents = [];
            state.selectedPitchEventKey = null;
            state.lastSeenLatestPitchEventKey = null;
            resetLivePitchMarker();
            return;
        }
        syncLatestPitchEvent(events);
        container.innerHTML = '';
        events.forEach((e) => {
            const row = document.createElement('div');
            row.className = 'h2h-item';
            if (state.selectedPitchEventKey && livePitchEventKey(e) === state.selectedPitchEventKey) {
                row.classList.add('pitch-selected');
            }
            const icon = liveEventIcon(e.type);
            const minute = e.minute ? '<span>' + escapeHtml(e.minute) + '</span>' : '<span>live</span>';
            const translatedText = translateLiveEventText(e.text || '', e.type);
            row.innerHTML =
                '<div class="h2h-item-head"><span>' + icon + '</span>' + minute + '</div>' +
                '<div class="h2h-item-score">' + escapeHtml(translatedText) + '</div>';
            if (Number.isFinite(e.fieldX) && Number.isFinite(e.fieldY)) {
                row.classList.add('pitch-selectable');
                row.addEventListener('click', () => {
                    state.selectedPitchEventKey = livePitchEventKey(e);
                    renderLiveEvents(events, match || state.selectedMatch);
                });
            }
            container.appendChild(row);
        });
        applyLivePitchMarkerFromEvents(events, match || state.selectedMatch);
    }

    function prettyLiveEventType(type) {
        return LiveEventRu.prettyLiveEventType(type, state.liveEventRuCompiled);
    }

    async function loadLiveEventTranslations() {
        if (state.liveEventRuCompiled) return;
        state.liveEventRuCompiled = await LiveEventRu.loadLiveEventTranslations('/miniapp/live_event_ru_translation.json');
    }

    function translateLiveEventText(text, type) {
        return LiveEventRu.translateLiveEventText(text, type, state.liveEventRuCompiled);
    }

    function positionLivePitchBadge(marker, pitch, xPercent, yPercent) {
        if (!marker) return;
        const meta = marker.querySelector('.live-pitch-marker-meta');
        if (!meta) return;
        const gap = 12;
        const inUpperHalf = yPercent <= 50;
        const inLeftHalf = xPercent <= 50;
        meta.style.top = inUpperHalf ? (gap + 'px') : 'auto';
        meta.style.bottom = inUpperHalf ? 'auto' : (gap + 'px');
        if (inLeftHalf) {
            meta.style.left = gap + 'px';
            meta.style.right = 'auto';
            meta.style.transform = 'none';
        } else {
            meta.style.left = 'auto';
            meta.style.right = gap + 'px';
            meta.style.transform = 'none';
        }
        if (pitch) {
            const pitchRect = pitch.getBoundingClientRect();
            const maxWidth = Math.max(120, Math.floor(pitchRect.width * 0.42));
            const labelEl = marker.querySelector('.live-pitch-marker-label');
            if (labelEl) {
                labelEl.style.maxWidth = maxWidth + 'px';
            }
        }
    }

    function closeScoreModal(clearSelection) {
        closeAiModal(false);
        hideModal($('#score-modal'));
        flashSavedScore();
        if (clearSelection !== false) {
            state.selectedMatch = null;
            state.currentRecommendation = null;
        }
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    function closeLiveMatchModal(clearSelection) {
        stopLiveMatchModalPolling();
        hideLivePitchStatsOverlay(false);
        resetLivePitchMarker();
        closePlayerModal();
        hideModal($('#live-modal'));
        if (clearSelection !== false) {
            state.selectedMatch = null;
        }
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    function shouldHideBackButton() {
        const scoreHidden = !$('#score-modal') || $('#score-modal').classList.contains('hidden');
        return scoreHidden
            && !isLiveModalOpen()
            && !state.teamModalOpened
            && !state.profileTeamModalOpened
            && !state.h2hModalOpened
            && !state.weekReviewModalOpened
            && !state.aiModalOpened
            && !state.predictWeekOpened
            && !state.predictCupsOpened
            && !state.myWeekOpened
            && !state.myCupsOpened
            && !state.myPredictionsNavOpened
            && !state.adminPanelOpened;
    }

    async function loadScoreModalH2h(match) {
        try {
            const items = await api('/h2h/' + encodeURIComponent(match.homeCode) + '/' + encodeURIComponent(match.awayCode));
            renderH2hList('#modal-h2h-content', items);
        } catch (e) {
            renderH2hList('#modal-h2h-content', [], e.message || 'Не удалось загрузить историю');
        }
    }

    async function loadScoreModalRecommendation(match, forceFresh) {
        if (match.cup) {
            return;
        }
        const modalMatchId = match.publicId;
        if (!(state.profile && state.profile.bettingRecommenderEnabled)) {
            if (state.selectedMatch && state.selectedMatch.publicId === modalMatchId) {
                renderModalRecommendation(null);
            }
            return;
        }
        const path = '/match/' + encodeURIComponent(match.homeCode) + '/'
            + encodeURIComponent(match.awayCode) + '/recommendation';
        try {
            const recommendation = forceFresh ? await api(path) : await apiCached(path);
            if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) {
                return;
            }
            renderModalRecommendation(recommendation || null);
        } catch (_) {
            if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) {
                return;
            }
        }
    }

    async function loadScoreModalInsights(match, forceFresh) {
        const modalMatchId = match.publicId;
        loadScoreModalRecommendation(match, forceFresh).catch(() => {});
        const path = '/match/' + encodeURIComponent(match.homeCode) + '/' + encodeURIComponent(match.awayCode) + '/insights';
        try {
            const insights = forceFresh ? await api(path) : await apiCached(path);
            if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) {
                return;
            }
            renderTeamFormDots('#modal-home-form', match.homeCode, insights.homeForm || []);
            renderTeamFormDots('#modal-away-form', match.awayCode, insights.awayForm || []);
            renderModalNews(insights.news || []);
            renderModalPrematch(
                insights.injuries || [],
                insights.homeLineup || [],
                insights.awayLineup || [],
                match
            );
        } catch (_) {
            if (!state.selectedMatch || state.selectedMatch.publicId !== modalMatchId) {
                return;
            }
            renderTeamFormDots('#modal-home-form', match.homeCode, []);
            renderTeamFormDots('#modal-away-form', match.awayCode, []);
            renderModalNews([]);
            renderModalPrematch([], [], [], match);
        }
    }

    function renderModalRecommendation(recommendation) {
        const section = $('#modal-recommendation-section');
        const summaryEl = $('#modal-recommendation-summary');
        const scoreEl = $('#modal-recommendation-score');
        if (!section || !summaryEl || !scoreEl) return;

        const enabled = state.profile && state.profile.bettingRecommenderEnabled;
        const hasTip = recommendation
            && recommendation.recommendedHome != null
            && recommendation.recommendedAway != null;
        state.currentRecommendation = (enabled && hasTip) ? recommendation : null;
        if (!state.currentRecommendation) {
            section.classList.add('hidden');
            return;
        }

        section.classList.remove('hidden');
        scoreEl.textContent = recommendation.recommendedHome + ':' + recommendation.recommendedAway;
        const lambda = 'λ '
            + Number(recommendation.expectedHomeGoals).toFixed(1)
            + ' : '
            + Number(recommendation.expectedAwayGoals).toFixed(1);
        const tipPct = Math.round(Number(recommendation.scoreProbability || 0) * 100);
        summaryEl.textContent = lambda + ' · tip ' + tipPct + '% · открыть матрицу';
    }

    const AI_STAT_METRICS = ['Ожидаемые голы', 'Шанс победы', 'Атака', 'Оборона', 'xG / матч', 'Форма'];

    function signedPoints(v) {
        const n = Number(v);
        return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(2).replace(/\.?0+$/, '');
    }

    function aiCellValue(mode, insight, h, a, p) {
        const t = insight && insight.breakdown && insight.breakdown[h] && insight.breakdown[h][a];
        if (mode === 'score' || !t) return p;
        const s = insight.scoring;
        return t[0] * s.exact + t[1] * s.diff + t[2] * s.outcome + t[3] * s.miss;
    }

    function aiCellLabel(mode, v) {
        if (mode === 'points') return signedPoints(v);
        return Math.round(v * 100) + '%';
    }

    function renderAiHeatmap(matrix, insight, rec, mode) {
        const el = $('#ai-heatmap');
        if (!el) return;
        const size = 6;
        let maxV = 0;
        let minV = Infinity;
        for (let h = 0; h < size; h++) {
            for (let a = 0; a < size; a++) {
                const v = aiCellValue(mode, insight, h, a, Number((matrix[h] || [])[a] || 0));
                if (v > maxV) maxV = v;
                if (v < minV) minV = v;
            }
        }
        const lo = mode === 'points' ? Math.min(0, minV) : 0;
        const sel = state.aiCell;
        let html = '<div class="ai-heatmap-corner" title="дома \\ в гостях"></div>';
        for (let a = 0; a < size; a++) html += '<div class="ai-heatmap-axis">' + a + '</div>';
        for (let h = 0; h < size; h++) {
            html += '<div class="ai-heatmap-axis">' + h + '</div>';
            for (let a = 0; a < size; a++) {
                const p = Number((matrix[h] || [])[a] || 0);
                const v = aiCellValue(mode, insight, h, a, p);
                const heat = maxV > lo ? Math.round(((v - lo) / (maxV - lo)) * 70) : 0;
                const isPick = h === rec.recommendedHome && a === rec.recommendedAway;
                const isSel = sel && sel.h === h && sel.a === a;
                html += '<button type="button" class="ai-heatmap-cell'
                    + (isPick ? ' is-pick' : '') + (isSel ? ' is-selected' : '')
                    + '" data-h="' + h + '" data-a="' + a + '" style="--heat:' + heat + ';--i:' + (h + a) + '">'
                    + '<span class="ai-heat-score">' + h + ':' + a + '</span>'
                    + '<span class="ai-heat-pct">' + aiCellLabel(mode, v) + '</span>'
                    + '</button>';
            }
        }
        el.innerHTML = html;
    }

    function renderAiCellDetail(matrix, insight, h, a) {
        const el = $('#ai-cell-detail');
        if (!el) return;
        const t = insight && insight.breakdown && insight.breakdown[h] && insight.breakdown[h][a];
        if (!t) {
            el.innerHTML = '';
            return;
        }
        const s = insight.scoring;
        const ev = t[0] * s.exact + t[1] * s.diff + t[2] * s.outcome + t[3] * s.miss;
        const row = (cls, label, pts, p) => '<li class="' + cls + '"><span>' + label
            + '</span><span>' + signedPoints(pts) + ' · <b>' + pctLabel(p) + '</b></span></li>';
        el.innerHTML = '<div class="ai-cell-title">Если поставить <b>' + h + ':' + a + '</b></div>'
            + '<ul class="ai-cell-tiers">'
            + row('t-exact', 'Точный счёт', s.exact, t[0])
            + row('t-diff', 'Та же разница голов', s.diff, t[1])
            + row('t-outcome', 'Угадан исход', s.outcome, t[2])
            + row('t-miss', 'Мимо', s.miss, t[3])
            + '</ul>'
            + '<div class="ai-cell-total">Шанс очков <b>' + pctLabel(1 - t[3])
            + '</b> · в среднем <b>' + signedPoints(ev) + '</b> за матч</div>';
    }

    function renderAiPointsBar(insight, rec) {
        const bar = $('#ai-points-bar');
        const legend = $('#ai-points-legend');
        const t = insight && insight.breakdown
            && insight.breakdown[rec.recommendedHome] && insight.breakdown[rec.recommendedHome][rec.recommendedAway];
        if (!t) {
            bar.classList.add('hidden');
            legend.classList.add('hidden');
            return;
        }
        const s = insight.scoring;
        const names = ['exact', 'diff', 'outcome', 'miss'];
        const labels = ['точный', 'разница', 'исход', 'мимо'];
        const pts = [s.exact, s.diff, s.outcome, s.miss];
        bar.innerHTML = t.map((p, i) => '<span class="seg seg-' + names[i] + '" style="flex:' + Math.max(p, 0.001) + '"></span>').join('');
        legend.innerHTML = t.map((p, i) => '<span class="leg"><i class="dot seg-' + names[i] + '"></i>'
            + labels[i] + ' ' + signedPoints(pts[i]) + ' · <b>' + pctLabel(p) + '</b></span>').join('');
        bar.classList.remove('hidden');
        legend.classList.remove('hidden');
    }

    function matchesWord(n) {
        const m10 = n % 10;
        const m100 = n % 100;
        if (m10 === 1 && m100 !== 11) return 'матч';
        if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'матча';
        return 'матчей';
    }

    function aiFreshnessLabel(rec) {
        if (rec.frozenAtMs) return 'Зафиксирован при старте матча';
        if (!rec.computedAtMs) return '';
        const at = new Date(rec.computedAtMs);
        const now = new Date();
        const time = String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0');
        const dayDiff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate())
            - new Date(at.getFullYear(), at.getMonth(), at.getDate())) / 86400000);
        const day = dayDiff === 0 ? 'сегодня'
            : dayDiff === 1 ? 'вчера'
            : String(at.getDate()).padStart(2, '0') + '.' + String(at.getMonth() + 1).padStart(2, '0');
        return 'Пересчитан ' + day + ' в ' + time;
    }

    function aiTrackLabel(track) {
        if (!track || !track.matches) return '';
        return 'Советы за сезон: в среднем ' + signedPoints(track.avgPoints) + ' за матч · '
            + track.matches + ' ' + matchesWord(track.matches) + ', точных ' + track.exact;
    }

    function renderAiMeta(rec) {
        const el = $('#ai-modal-meta');
        if (!el) return;
        const lines = [aiFreshnessLabel(rec), aiTrackLabel(rec.track)].filter(Boolean);
        el.innerHTML = lines.map((l) => '<div>' + escapeHtml(l) + '</div>').join('');
        el.classList.toggle('hidden', !lines.length);
    }

    function openAiModal() {
        const recommendation = state.currentRecommendation;
        const match = state.selectedMatch;
        const modal = $('#ai-modal');
        if (!recommendation || !modal) return;

        const homeCode = (match && match.homeCode) || 'HOME';
        const awayCode = (match && match.awayCode) || 'AWAY';
        const dist = recommendation.distribution;
        const insight = recommendation.insight;
        const hasMatrix = !!(dist && dist.matrix && dist.matrix.length);
        const pickT = insight && insight.breakdown
            && (insight.breakdown[recommendation.recommendedHome] || [])[recommendation.recommendedAway];

        $('#ai-modal-title').textContent = homeCode + ' — ' + awayCode;
        $('#ai-modal-tip-score').textContent =
            recommendation.recommendedHome + ':' + recommendation.recommendedAway;
        $('#ai-modal-tip-prob').textContent = pickT
            ? 'Очки получим с шансом ' + pctLabel(1 - pickT[3]) + ' · точный счёт ' + pctLabel(pickT[0])
              + ' · в среднем ' + signedPoints(insight.expectedPoints) + ' за матч'
            : 'Шанс точного счёта ' + pctLabel(recommendation.scoreProbability);
        renderAiPointsBar(insight, recommendation);
        renderAiMeta(recommendation);

        const analysisSection = $('#ai-modal-analysis-section');
        const analysisEl = $('#ai-modal-analysis');
        const analysisText = recommendation.analysis;
        if (analysisEl) {
            if (analysisText) {
                analysisEl.innerHTML = String(analysisText)
                    .split(/\n\n+/)
                    .map((p) => p.trim())
                    .filter(Boolean)
                    .map((p) => '<p>' + escapeHtml(p) + '</p>')
                    .join('');
            } else {
                analysisEl.innerHTML = '';
            }
        }
        if (analysisSection) {
            analysisSection.classList.toggle('hidden', !analysisText);
        }

        const reasonsSection = $('#ai-modal-reasons-section');
        const reasons = (insight && insight.reasons) || [];
        const reasonsEl = $('#ai-reasons');
        reasonsEl.innerHTML = '';
        reasons.forEach((line) => {
            const li = document.createElement('li');
            li.textContent = line;
            reasonsEl.appendChild(li);
        });
        reasonsSection.classList.toggle('hidden', !reasons.length);

        const marketsSection = $('#ai-modal-markets');
        const heatmapSection = $('#ai-modal-heatmap-section');
        if (hasMatrix) {
            marketsSection.classList.remove('hidden');
            heatmapSection.classList.remove('hidden');
            $('#ai-markets-1x2').innerHTML =
                marketChipHtml('1', dist.homeWin)
                + marketChipHtml('X', dist.draw)
                + marketChipHtml('2', dist.awayWin);
            $('#ai-markets-extra').innerHTML =
                marketChipHtml('ОЗ', dist.btts)
                + marketChipHtml('ТБ 1.5', dist.over15)
                + marketChipHtml('ТБ 2.5', dist.over25)
                + marketChipHtml('ТБ 3.5', dist.over35);
            state.aiMode = 'points';
            state.aiCell = { h: recommendation.recommendedHome, a: recommendation.recommendedAway };
            $$('#ai-heat-modes .ai-heat-mode').forEach((b) => b.classList.toggle('is-active', b.dataset.mode === 'points'));
            renderAiHeatmap(dist.matrix, insight, recommendation, state.aiMode);
            renderAiCellDetail(dist.matrix, insight, state.aiCell.h, state.aiCell.a);
            const heatEl = $('#ai-heatmap');
            heatEl.classList.remove('intro');
            void heatEl.offsetWidth;
            heatEl.classList.add('intro');
            setTimeout(() => heatEl.classList.remove('intro'), 1200);
        } else {
            marketsSection.classList.add('hidden');
            heatmapSection.classList.add('hidden');
            $('#ai-heatmap').innerHTML = '';
        }

        const statsSection = $('#ai-modal-stats-section');
        const rows = (recommendation.explanationRows || []).filter((r) => AI_STAT_METRICS.includes(r.metric));
        const tableWrap = $('#ai-modal-table-wrap');
        if (rows.length) {
            let html = '<table class="modal-recommendation-table"><thead><tr>'
                + '<th></th>'
                + '<th class="col-side">' + escapeHtml(homeCode) + '</th>'
                + '<th class="col-side">' + escapeHtml(awayCode) + '</th>'
                + '</tr></thead><tbody>';
            rows.forEach((row) => {
                html += '<tr>'
                    + '<td class="col-metric">' + escapeHtml(row.metric || '') + '</td>'
                    + '<td class="col-side">' + escapeHtml(row.home != null ? row.home : '—') + '</td>'
                    + '<td class="col-side">' + escapeHtml(row.away != null ? row.away : '—') + '</td>'
                    + '</tr>';
            });
            tableWrap.innerHTML = html + '</tbody></table>';
            statsSection.classList.remove('hidden');
        } else {
            tableWrap.innerHTML = '';
            statsSection.classList.add('hidden');
        }

        state.aiModalOpened = true;
        modal.classList.remove('hidden');
        tg.BackButton.show();
    }

    function onAiHeatmapInteraction(event) {
        const recommendation = state.currentRecommendation;
        const dist = recommendation && recommendation.distribution;
        if (!dist || !dist.matrix) return;
        const insight = recommendation.insight;
        const modeBtn = event.target.closest('.ai-heat-mode');
        const cell = event.target.closest('.ai-heatmap-cell');
        if (modeBtn) {
            state.aiMode = modeBtn.dataset.mode;
            $$('#ai-heat-modes .ai-heat-mode').forEach((b) => b.classList.toggle('is-active', b === modeBtn));
        } else if (cell) {
            state.aiCell = { h: Number(cell.dataset.h), a: Number(cell.dataset.a) };
        } else {
            return;
        }
        renderAiHeatmap(dist.matrix, insight, recommendation, state.aiMode);
        renderAiCellDetail(dist.matrix, insight, state.aiCell.h, state.aiCell.a);
    }

    function closeAiModal(manageBackButton) {
        hideModal($('#ai-modal'));
        state.aiModalOpened = false;
        if (manageBackButton !== false && shouldHideBackButton()) {
            tg.BackButton.hide();
        } else if (manageBackButton !== false && state.selectedMatch && !$('#score-modal').classList.contains('hidden')) {
            tg.BackButton.show();
        }
    }

    function renderTeamFormDots(containerSelector, teamCode, items) {
        const container = $(containerSelector);
        if (!container) return;
        container.innerHTML = '';
        if (!items || !items.length) {
            container.innerHTML = '<span class="team-form-empty">—</span>';
            return;
        }
        items.forEach((item) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'team-form-btn';
            const dot = document.createElement('span');
            dot.className = 'form-dot ' + formDotClassByOutcome(item.outcome);
            dot.setAttribute('aria-hidden', 'true');
            btn.appendChild(dot);
            btn.setAttribute('aria-label', item.home
                ? (teamCode + ' ' + (item.ownScore ?? 0) + ':' + (item.opponentScore ?? 0) + ' ' + (item.opponentCode || '?'))
                : ((item.opponentCode || '?') + ' ' + (item.opponentScore ?? 0) + ':' + (item.ownScore ?? 0) + ' ' + teamCode));
            btn.addEventListener('click', () => {
                const own = item.ownScore ?? 0;
                const opp = item.opponentScore ?? 0;
                const opponent = item.opponentCode || '?';
                const datePart = item.kickoff ? (' · ' + item.kickoff) : '';
                // Real match order: home first, so away games read e.g. NOT 0:0 TOT
                const line = item.home
                    ? (teamCode + ' ' + own + ':' + opp + ' ' + opponent)
                    : (opponent + ' ' + opp + ':' + own + ' ' + teamCode);
                showToast(line + datePart);
            });
            container.appendChild(btn);
        });
    }

    function renderModalNews(newsItems) {
        const container = $('#modal-news-content');
        if (!container) return;
        if (!newsItems || !newsItems.length) {
            container.innerHTML = '<p class="empty-state">Новостей пока нет</p>';
            return;
        }
        container.innerHTML = '';
        newsItems.forEach((item) => {
            const row = document.createElement('a');
            row.className = 'h2h-item modal-news-item';
            row.href = /^https?:\/\//i.test(item.url || '') ? item.url : '#';
            row.target = '_blank';
            row.rel = 'noopener noreferrer';
            const published = item.publishedAt ? ('<span class="modal-news-time">' + escapeHtml(item.publishedAt) + '</span>') : '';
            row.innerHTML =
                '<span class="modal-news-title">' + escapeHtml(item.title) + '</span>' +
                published;
            container.appendChild(row);
        });
    }

    function renderModalPrematch(injuries, homeLineup, awayLineup, match) {
        const section = $('#modal-prematch-section');
        const lineupsBlock = $('#modal-lineups-block');
        const lineupsContainer = $('#modal-lineups-content');
        const injuriesBlock = $('#modal-injuries-block');
        const injuriesContainer = $('#modal-injuries-content');
        if (!section) return;

        const homeCode = (match && match.homeCode) || 'HOME';
        const awayCode = (match && match.awayCode) || 'AWAY';
        const homeXi = homeLineup || [];
        const awayXi = awayLineup || [];
        const hasLineups = homeXi.length > 0 || awayXi.length > 0;
        const injuryItems = injuries || [];
        const hasInjuries = injuryItems.length > 0;

        if (lineupsBlock && lineupsContainer) {
            if (!hasLineups) {
                lineupsBlock.classList.add('hidden');
                lineupsContainer.innerHTML = '';
            } else {
                lineupsBlock.classList.remove('hidden');
                lineupsContainer.innerHTML = '<div class="modal-lineups-grid">'
                    + lineupColHtml(homeCode, homeXi)
                    + lineupColHtml(awayCode, awayXi)
                    + '</div>';
            }
        }

        if (injuriesBlock && injuriesContainer) {
            if (!hasInjuries) {
                injuriesBlock.classList.add('hidden');
                injuriesContainer.innerHTML = '';
            } else {
                injuriesBlock.classList.remove('hidden');
                const home = injuryItems.filter((i) => i.teamCode === homeCode);
                const away = injuryItems.filter((i) => i.teamCode === awayCode);
                injuriesContainer.innerHTML = '<div class="modal-injuries-grid">'
                    + injuryColHtml(homeCode, home)
                    + injuryColHtml(awayCode, away)
                    + '</div>';
            }
        }

        section.classList.toggle('hidden', !hasLineups && !hasInjuries);
    }

    function lineupColHtml(code, list) {
        if (!list.length) {
            return '<div class="modal-lineups-col">'
                + '<div class="modal-lineups-code">' + escapeHtml(code) + '</div>'
                + '<p class="empty-state">—</p></div>';
        }
        let html = '<div class="modal-lineups-col">'
            + '<div class="modal-lineups-code">' + escapeHtml(code) + '</div><ul class="modal-lineups-list">';
        list.forEach((p) => {
            const num = p.number != null ? String(p.number) : '';
            html += '<li>'
                + (num ? ('<span class="modal-lineups-num">' + escapeHtml(num) + '</span>') : '')
                + '<span class="modal-lineups-name">' + escapeHtml(shortPlayerName(p.name)) + '</span>'
                + '</li>';
        });
        html += '</ul></div>';
        return html;
    }

    function injuryColHtml(code, list) {
        if (!list.length) {
            return '<div class="modal-injuries-col">'
                + '<div class="modal-injuries-code">' + escapeHtml(code) + '</div>'
                + '<p class="empty-state">—</p></div>';
        }
        let html = '<div class="modal-injuries-col">'
            + '<div class="modal-injuries-code">' + escapeHtml(code) + '</div><ul class="modal-injuries-list">';
        list.forEach((item) => {
            const meta = injuryKindMeta(item.kind);
            html += '<li>'
                + '<span class="modal-injury-kind ' + meta.cls + '" title="' + escapeHtml(meta.title) + '" aria-label="'
                + escapeHtml(meta.title) + '">' + meta.symbol + '</span>'
                + '<span class="modal-injuries-name">' + escapeHtml(item.playerName || '') + '</span>'
                + '</li>';
        });
        html += '</ul></div>';
        return html;
    }

    function renderH2hList(containerSelector, items, errorMessage) {
        const container = $(containerSelector);
        if (!container) return;
        if (errorMessage) {
            container.innerHTML = '<p class="empty-state">' + escapeHtml(errorMessage) + '</p>';
            return;
        }
        if (!items || !items.length) {
            container.innerHTML = '<p class="empty-state">Нет данных по очным встречам</p>';
            return;
        }
        container.innerHTML = '';
        items.forEach((h) => {
            const row = document.createElement('div');
            row.className = 'h2h-item';
            row.innerHTML =
                '<div class="h2h-item-head">' +
                '<span>' + escapeHtml(h.leagueName || 'Лига') + '</span>' +
                '<span>' + escapeHtml(h.kickoff) + '</span>' +
                '</div>' +
                '<div class="h2h-item-score">' + escapeHtml(h.homeCode) + ' ' + (h.homeScore ?? '-') + ' : ' + (h.awayScore ?? '-') + ' ' + escapeHtml(h.awayCode) + '</div>';
            container.appendChild(row);
        });
    }

    function bindTeamProfileTap(el, getCode) {
        if (!el || el.dataset.teamTapBound === '1') return;
        el.dataset.teamTapBound = '1';
        el.classList.add('is-clickable');
        el.setAttribute('role', 'button');
        el.tabIndex = 0;
        const open = (e) => {
            e.preventDefault();
            e.stopPropagation();
            const code = typeof getCode === 'function' ? getCode() : getCode;
            if (!code) {
                showToast('Нет профиля команды', 'error');
                return;
            }
            openTeamModal(code);
        };
        el.addEventListener('click', open);
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') open(e);
        });
    }

    function wireMatchHeaderTeamTaps() {
        bindTeamProfileTap($('#modal-home-logo'), () => state.selectedMatch && state.selectedMatch.homeCode);
        bindTeamProfileTap($('#modal-away-logo'), () => state.selectedMatch && state.selectedMatch.awayCode);
        bindTeamProfileTap($('#modal-home-code'), () => state.selectedMatch && state.selectedMatch.homeCode);
        bindTeamProfileTap($('#modal-away-code'), () => state.selectedMatch && state.selectedMatch.awayCode);
        bindTeamProfileTap($('#live-modal-home-logo'), () => state.selectedMatch && state.selectedMatch.homeCode);
        bindTeamProfileTap($('#live-modal-away-logo'), () => state.selectedMatch && state.selectedMatch.awayCode);
        bindTeamProfileTap($('#live-modal-home-code'), () => state.selectedMatch && state.selectedMatch.homeCode);
        bindTeamProfileTap($('#live-modal-away-code'), () => state.selectedMatch && state.selectedMatch.awayCode);
    }

    async function openTeamModal(teamCode) {
        if (!teamCode) {
            showToast('Нет профиля команды', 'error');
            return;
        }
        state.selectedTeamCode = teamCode;
        state.teamModalOpened = true;
        $('#team-modal-title').textContent = teamCode;
        $('#team-profile-code').textContent = teamCode;
        $('#team-profile-meta').textContent = 'Загрузка…';
        setLogoSrc($('#team-profile-logo'), '');
        renderTeamFormDots('#team-profile-form', teamCode, []);
        $('#team-stats-section').classList.add('hidden');
        $('#team-stats-grid').innerHTML = '';
        $('#team-leaders-section').classList.add('hidden');
        $('#team-leaders-table-wrap').innerHTML = '';
        $('#team-last-list').innerHTML = '<li class="empty-state">Загрузка…</li>';
        $('#team-next-list').innerHTML = '<li class="empty-state">Загрузка…</li>';
        $('#team-modal').classList.remove('hidden');
        tg.BackButton.show();
        try {
            const data = await api('/team/' + encodeURIComponent(teamCode));
            $('#team-modal-title').textContent = data.teamName || teamCode;
            $('#team-profile-code').textContent = data.teamCode || teamCode;
            setLogoSrc($('#team-profile-logo'), data.logo || '');
            const metaParts = [];
            if (data.place != null) metaParts.push(data.place + ' место');
            if (data.points != null) metaParts.push(data.points + ' очк.');
            if (data.played != null) {
                metaParts.push('И ' + data.played
                    + ' · В ' + (data.won ?? '—')
                    + ' · Н ' + (data.drawn ?? '—')
                    + ' · П ' + (data.lost ?? '—'));
            }
            if (data.goalsFor != null && data.goalsAgainst != null) {
                metaParts.push('Мячи ' + data.goalsFor + ':' + data.goalsAgainst);
            }
            $('#team-profile-meta').textContent = metaParts.join(' · ') || '';
            renderTeamFormDots('#team-profile-form', data.teamCode || teamCode, data.form || []);
            renderTeamSeasonStats(data.seasonStats || null);
            renderTeamLeaders(data.leaders || []);
            fillTeamMatchesList('#team-last-list', data.lastMatches || [], 'past');
            fillTeamMatchesList('#team-next-list', data.upcomingMatches || [], 'next');
        } catch (e) {
            $('#team-profile-meta').textContent = e.message || 'Ошибка';
            $('#team-stats-section').classList.add('hidden');
            $('#team-stats-grid').innerHTML = '';
            $('#team-last-list').innerHTML = '<li class="empty-state">' + escapeHtml(e.message || 'Ошибка') + '</li>';
            $('#team-next-list').innerHTML = '<li class="empty-state">—</li>';
        }
    }

    function fmtStatDelta(v) {
        if (v == null || Number.isNaN(Number(v))) return null;
        const n = Number(v);
        const body = fmtStatNum(Math.abs(n));
        if (body == null) return null;
        if (n > 0) return '+' + body;
        if (n < 0) return '−' + body;
        return body;
    }

    function renderTeamSeasonStats(stats) {
        const section = $('#team-stats-section');
        const grid = $('#team-stats-grid');
        if (!section || !grid) return;
        closeTeamStatTip();
        if (!stats) {
            section.classList.add('hidden');
            grid.innerHTML = '';
            grid.className = 'team-stats-grid';
            return;
        }
        const groups = [
            {
                title: 'Атака и оборона',
                cells: [
                    { key: 'gf', label: 'Г / М', value: fmtStatNum(stats.scoredPerMatch), tip: 'Голы за матч' },
                    { key: 'ga', label: 'Пр / М', value: fmtStatNum(stats.concededPerMatch), tip: 'Пропущенные за матч' },
                    { key: 'o25', label: 'ТБ 2.5', value: fmtStatPct(stats.over25Pct), tip: 'Доля матчей с тоталом больше 2.5' }
                ]
            },
            {
                title: 'Ожидаемые голы',
                cells: [
                    { key: 'xg', label: 'xG', value: fmtStatNum(stats.xg), tip: 'Ожидаемые голы за матч' },
                    { key: 'xga', label: 'xGA', value: fmtStatNum(stats.xga), tip: 'Ожидаемые пропущенные за матч' },
                    {
                        key: 'gdelta',
                        label: 'Δ голы',
                        value: fmtStatDelta(stats.goalsDelta),
                        tip: 'Средние голы за матч минус xG. Плюс — забивают больше ожидаемого',
                        tone: stats.goalsDelta != null && Number(stats.goalsDelta) > 0
                            ? 'pos'
                            : (stats.goalsDelta != null && Number(stats.goalsDelta) < 0 ? 'neg' : null)
                    }
                ]
            },
            {
                title: 'Надёжность',
                cells: [
                    { key: 'btts', label: 'ОЗ', value: fmtStatPct(stats.bttsPct), tip: 'Обе забьют — доля матчей' },
                    { key: 'cs', label: 'СМ %', value: fmtStatPct(stats.csPct), tip: 'Сухие матчи — доля игр без пропущенных' },
                    { key: 'csc', label: 'Сухие', value: stats.cleanSheets != null ? String(stats.cleanSheets) : null, tip: 'Число сухих матчей' }
                ]
            },
            {
                title: 'Игровой сценарий',
                cells: [
                    { key: 'sf', label: 'Откр.%', value: fmtStatPct(stats.scoredFirstPct), tip: 'Доля матчей сезона, где команда открыла счёт' },
                    { key: 'lead', label: 'Лидер %', value: fmtStatPct(stats.leadPct), tip: 'Доля времени сезона, проведённая впереди' },
                    { key: 'trail', label: 'Отст.%', value: fmtStatPct(stats.trailPct), tip: 'Доля времени сезона, проведённая позади' },
                    { key: 'eqs', label: 'Эквал.заб', value: fmtStatPct(stats.equaliserScoredPct), tip: 'Доля случаев, когда команда сравнивала счёт' },
                    { key: 'eqc', label: 'Эквал.пр', value: fmtStatPct(stats.equaliserConcededPct), tip: 'Доля случаев, когда соперник сравнивал счёт' },
                    { key: 'fgm', label: '1-й гол\'', value: fmtStatNum(stats.avgFirstGoalMin), tip: 'Средняя минута первого гола команды в матчах сезона' }
                ]
            },
            {
                title: 'Дом / выезд',
                cells: [
                    { key: 'hppg', label: 'ППГ дома', value: fmtStatNum(stats.homePpg), tip: 'Очки за матч дома' },
                    { key: 'appg', label: 'ППГ выезд', value: fmtStatNum(stats.awayPpg), tip: 'Очки за матч на выезде' }
                ]
            },
            {
                title: 'К перерыву',
                cells: [
                    { key: 'wht', label: 'Лидер HT', value: fmtStatPct(stats.winningAtHtPct), tip: 'Доля матчей с лидерством к перерыву' },
                    { key: 'htppg', label: 'ППГ HT', value: fmtStatNum(stats.htPpg), tip: 'Очки за первый тайм' }
                ]
            },
            {
                title: 'Стиль',
                cells: [
                    { key: 'poss', label: 'Владение', value: fmtStatPct(stats.possessionPct), tip: 'Среднее владение мячом' },
                    { key: 'sh', label: 'Удары / М', value: fmtStatNum(stats.shotsPerMatch), tip: 'Удары за матч' },
                    { key: 'sot', label: 'В створ / М', value: fmtStatNum(stats.shotsOnTargetPerMatch), tip: 'Удары в створ за матч' }
                ]
            }
        ].map((g) => ({
            title: g.title,
            cells: g.cells.filter((c) => c.value != null)
        })).filter((g) => g.cells.length);

        if (!groups.length) {
            section.classList.add('hidden');
            grid.innerHTML = '';
            grid.className = 'team-stats-grid';
            return;
        }
        section.classList.remove('hidden');
        grid.className = 'team-stats-groups';
        grid.innerHTML = groups.map((g) =>
            '<div class="team-stats-group">'
            + '<div class="team-stats-group-title">' + escapeHtml(g.title) + '</div>'
            + '<div class="team-stats-grid">'
            + g.cells.map((c) =>
                '<button type="button" class="team-stat-cell'
                + (c.tone === 'pos' ? ' team-stat-pos' : '')
                + (c.tone === 'neg' ? ' team-stat-neg' : '')
                + '" data-stat-key="' + escapeHtml(c.key) + '"'
                + ' data-stat-tip="' + escapeHtml(c.tip) + '"'
                + ' data-stat-label="' + escapeHtml(c.label) + '">'
                + '<span class="team-stat-label">' + escapeHtml(c.label) + '</span>'
                + '<span class="team-stat-value">' + escapeHtml(c.value) + '</span>'
                + '</button>'
            ).join('')
            + '</div></div>'
        ).join('');
        grid.querySelectorAll('.team-stat-cell').forEach((cell) => {
            cell.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleTeamStatTip(section, cell);
            });
        });
    }

    function closeTeamStatTip() {
        const tip = document.querySelector('#team-stats-section .team-stat-tip');
        if (tip) tip.remove();
        document.querySelectorAll('#team-stats-section .team-stat-cell.is-tip-open')
            .forEach((el) => el.classList.remove('is-tip-open'));
    }

    function toggleTeamStatTip(section, cell) {
        const key = cell.getAttribute('data-stat-key') || '';
        const open = section.querySelector('.team-stat-tip');
        if (open && open.dataset.key === key) {
            closeTeamStatTip();
            return;
        }
        closeTeamStatTip();
        const label = cell.getAttribute('data-stat-label') || '';
        const text = cell.getAttribute('data-stat-tip') || '';
        const tip = document.createElement('div');
        tip.className = 'team-stat-tip';
        tip.dataset.key = key;
        tip.innerHTML = '<strong>' + escapeHtml(label) + '</strong>'
            + '<span>' + escapeHtml(text) + '</span>';
        section.appendChild(tip);
        cell.classList.add('is-tip-open');
        const sr = section.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const tipW = tip.offsetWidth;
        let left = cr.left - sr.left + (cr.width - tipW) / 2;
        left = Math.max(8, Math.min(left, section.clientWidth - tipW - 8));
        tip.style.left = left + 'px';
        tip.style.top = (cr.bottom - sr.top + section.scrollTop + 8) + 'px';
    }

    document.addEventListener('click', (e) => {
        if (e.target.closest('#team-stats-section .team-stat-cell')) return;
        closeTeamStatTip();
    });

    function renderTeamLeaders(leaders) {
        const section = $('#team-leaders-section');
        const wrap = $('#team-leaders-table-wrap');
        if (!section || !wrap) return;
        if (!leaders.length) {
            section.classList.add('hidden');
            wrap.innerHTML = '';
            return;
        }
        section.classList.remove('hidden');
        let html = '<table class="team-leaders-table"><thead><tr>'
            + '<th>Игрок</th>'
            + '<th class="num">И</th>'
            + '<th class="num">Г</th>'
            + '<th class="num">А</th>'
            + '<th class="num">Сейв</th>'
            + '</tr></thead><tbody>';
        leaders.forEach((p) => {
            const saves = p.saves != null ? String(p.saves) : '—';
            html += '<tr>'
                + '<td>' + escapeHtml(p.name || '')
                + (p.position ? ('<span class="pos">' + escapeHtml(p.position) + '</span>') : '')
                + '</td>'
                + '<td class="num">' + (p.appearances ?? 0) + '</td>'
                + '<td class="num">' + (p.goals ?? 0) + '</td>'
                + '<td class="num">' + (p.assists ?? 0) + '</td>'
                + '<td class="num">' + saves + '</td>'
                + '</tr>';
        });
        html += '</tbody></table>';
        wrap.innerHTML = html;
    }

    function fillTeamMatchesList(selector, matches, kind) {
        const list = $(selector);
        list.innerHTML = '';
        if (!matches.length) {
            list.innerHTML = '<li class="empty-state">Нет матчей</li>';
            return;
        }
        matches.forEach((m) => list.appendChild(renderTeamMatchItem(m, openH2hModalForMatch, kind)));
    }

    function openH2hModalForMatch(match) {
        state.h2hModalOpened = true;
        $('#h2h-modal-title').textContent = 'История: ' + match.homeCode + ' — ' + match.awayCode;
        $('#h2h-modal-content').innerHTML = '<p class="empty-state">Загрузка…</p>';
        $('#h2h-modal').classList.remove('hidden');
        tg.BackButton.show();
        api('/h2h/' + encodeURIComponent(match.homeCode) + '/' + encodeURIComponent(match.awayCode))
            .then((items) => renderH2hList('#h2h-modal-content', items))
            .catch((e) => renderH2hList('#h2h-modal-content', [], e.message || 'Ошибка загрузки'));
    }

    function signedAvg(v) {
        if (v == null) return '—';
        return (v > 0 ? '+' : '') + String(v);
    }

    function renderProfileTeamPredictions(data) {
        $('#profile-team-name').textContent = data.teamName || data.teamCode;
        setLogoSrc($('#profile-team-logo'), data.logo || '');
        const items = data.items || [];
        const predicted = items.filter((item) => item.predictHome != null).length;
        $('#profile-team-meta').textContent = items.length
            ? items.length + ' ' + matchesWord(items.length) + ' · с вашим прогнозом ' + predicted
            : 'Матчей пока нет';

        const summary = $('#profile-team-summary');
        const cells = [['Вы', data.avgPoints], ['ИИ', data.aiAvgPoints], ['Остальные', data.othersAvgPoints]];
        summary.innerHTML = cells.map(([label, v]) =>
            '<div class="team-stat-cell"><span class="team-stat-label">' + label + '</span>'
            + '<span class="team-stat-value">' + escapeHtml(signedAvg(v)) + '</span></div>').join('');
        $('#profile-team-summary-section').classList.toggle('hidden', !data.matches);

        const list = $('#profile-team-matches');
        list.innerHTML = '';
        if (!data.items || !data.items.length) {
            list.innerHTML = '<li class="empty-state">Матчей этой команды пока нет</li>';
            return;
        }
        data.items.forEach((item) => {
            const li = document.createElement('li');
            li.className = 'list-item review-item';
            li.style.cursor = 'default';
            const parts = [];
            parts.push(item.finished ? 'счёт ' + item.homeScore + ':' + item.awayScore : 'ещё не сыгран');
            parts.push(item.predictHome == null
                ? 'прогноз не сделан'
                : 'ваш ' + item.predictHome + ':' + item.predictAway);
            if (item.aiHome != null && item.aiAway != null) {
                parts.push('ИИ ' + item.aiHome + ':' + item.aiAway
                    + (item.aiPoints != null ? ' (' + signedAvg(item.aiPoints) + ')' : ''));
            }
            if (item.othersAvgPoints != null) {
                parts.push('остальные ' + signedAvg(item.othersAvgPoints));
            }
            const title = escapeHtml(item.homeCode) + ' — ' + escapeHtml(item.awayCode)
                + (item.kickoff ? ' <span class="profile-team-match-date">· ' + escapeHtml(item.kickoff) + '</span>' : '')
                + (item.cup ? ' ' + competitionBadgeHtml(item, false) : '')
                + (item.weekBonus ? ' <span class="badge badge-bonus">бонус</span>' : '');
            li.innerHTML =
                '<div class="list-item-main">' +
                '<div class="list-item-title">' + title + '</div>' +
                '<div class="list-item-sub">' + escapeHtml(parts.join(' · ')) + '</div>' +
                '</div>' +
                '<span class="pts">' + (item.points == null ? '—' : escapeHtml(signedAvg(item.points))) + '</span>';
            list.appendChild(li);
        });
        playEntrance(list);
    }

    async function openProfileTeamModal(teamCode) {
        if (!teamCode) return;
        state.profileTeamModalOpened = true;
        $('#profile-team-code').textContent = teamCode;
        $('#profile-team-name').textContent = teamCode;
        $('#profile-team-meta').textContent = 'Загрузка…';
        setLogoSrc($('#profile-team-logo'), '');
        $('#profile-team-summary-section').classList.add('hidden');
        $('#profile-team-matches').innerHTML = '<li class="empty-state">Загрузка…</li>';
        $('#profile-team-modal').classList.remove('hidden');
        tg.BackButton.show();
        try {
            const data = await api('/profile/team/' + encodeURIComponent(teamCode));
            if (!state.profileTeamModalOpened) return;
            renderProfileTeamPredictions(data);
        } catch (e) {
            $('#profile-team-meta').textContent = '';
            $('#profile-team-matches').innerHTML = '<li class="empty-state">Не удалось загрузить</li>';
            showToast(e.message, 'error');
        }
    }

    function closeProfileTeamModal() {
        hideModal($('#profile-team-modal'));
        state.profileTeamModalOpened = false;
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    function closeTeamModal() {
        hideModal($('#team-modal'));
        state.teamModalOpened = false;
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    function closeH2hModal() {
        hideModal($('#h2h-modal'));
        state.h2hModalOpened = false;
        if (shouldHideBackButton()) {
            tg.BackButton.hide();
        }
    }

    async function savePrediction(match, homeScore, awayScore) {
        setScoreButtonsDisabled(true);
        showToast('Сохраняем прогноз…', '');
        try {
            const body = {
                homeCode: match.homeCode,
                awayCode: match.awayCode,
                homeScore,
                awayScore
            };
            if (match.cup && match.cupMatchId != null) {
                body.cupMatchId = match.cupMatchId;
            }
            const res = await apiWithRetry('/predictions', {
                method: 'POST',
                body: JSON.stringify(body)
            });
            if (!res.ok) {
                showToast(res.message || 'Не удалось сохранить прогноз', 'error');
                return;
            }
            const scoresMatch = res.predictHome === homeScore && res.predictAway === awayScore;
            if (!scoresMatch) {
                const verified = await verifyPredictionSaved(match, homeScore, awayScore);
                if (!verified) {
                    showToast('Прогноз мог не сохраниться. Проверьте «Мои прогнозы» или попробуйте снова.', 'error');
                    return;
                }
            }
            showToast(res.message || 'Прогноз сохранён', 'success');
            state.pendingScoreFlash = matchKey(match);
            tg.HapticFeedback?.notificationOccurred('success');
            applyPredictionToScoreModal(match, homeScore, awayScore);
            await refreshAfterPredictionChange();
        } catch (e) {
            const verified = await verifyPredictionSaved(match, homeScore, awayScore);
            if (verified) {
                showToast('Прогноз сохранён (подтверждено на сервере)', 'success');
                state.pendingScoreFlash = matchKey(match);
                tg.HapticFeedback?.notificationOccurred('success');
                applyPredictionToScoreModal(match, homeScore, awayScore);
                await refreshAfterPredictionChange();
                return;
            }
            showToast(e.message || 'Не удалось сохранить прогноз', 'error');
        } finally {
            setScoreButtonsDisabled(false);
        }
    }

    async function deletePrediction() {
        const m = state.selectedMatch;
        if (!m) return;
        setScoreButtonsDisabled(true);
        try {
            const path = (m.cup && m.cupMatchId != null)
                ? '/predictions?cupMatchId=' + encodeURIComponent(m.cupMatchId)
                : '/predictions?homeCode=' + encodeURIComponent(m.homeCode) + '&awayCode=' + encodeURIComponent(m.awayCode);
            const res = await apiWithRetry(path, { method: 'DELETE' });
            showToast(res.message, res.ok ? 'success' : 'error');
            if (res.ok) {
                applyPredictionToScoreModal(m, null, null);
                await refreshAfterPredictionChange();
            }
        } catch (e) {
            showToast(e.message || 'Не удалось удалить прогноз', 'error');
        } finally {
            setScoreButtonsDisabled(false);
        }
    }

    /** One-shot entrance animation (CSS .entering); removed so background re-renders do not replay it. */
    function playEntrance(el) {
        el.classList.remove('entering');
        void el.offsetWidth;
        el.classList.add('entering');
        setTimeout(() => el.classList.remove('entering'), 900);
    }

    async function showScreen(name) {
        $$('.screen').forEach(s => s.classList.remove('active'));
        $$('.nav-btn').forEach(b => b.classList.remove('active'));
        const screenEl = $('#screen-' + name);
        screenEl.classList.add('active');
        playEntrance(screenEl);
        document.querySelector('[data-screen="' + name + '"]').classList.add('active');
        try {
            if (name === 'today' && !state.todayLoaded) {
                await loadTodayMatches();
            }
            if (name === 'stats' && !state.chartLoaded) {
                await loadPointsChart();
            }
            if (name === 'my') {
                resetProfileHomeView(false);
                await loadProfileStats();
            }
        } catch (e) {
            showToast(e.message, 'error');
        }
    }

    function resetProfileHomeView(showBack) {
        const home = $('#profile-home');
        if (home) home.classList.remove('hidden');
        $('#my-weeks').classList.add('hidden');
        $('#my-cups').classList.add('hidden');
        $('#my-predictions').classList.add('hidden');
        const review = $('#my-review-card');
        if (review) review.classList.add('hidden');
        state.myWeekOpened = false;
        state.myCupsOpened = false;
        state.myCupCompetition = null;
        state.myPredictionsNavOpened = false;
        if (!showBack) {
            tg.BackButton.hide();
        }
    }

    async function openMyPredictionsNav() {
        const home = $('#profile-home');
        if (home) home.classList.add('hidden');
        $('#my-predictions').classList.add('hidden');
        $('#my-cups').classList.add('hidden');
        $('#my-weeks').classList.remove('hidden');
        state.myPredictionsNavOpened = true;
        state.myWeekOpened = false;
        state.myCupsOpened = false;
        state.myCupCompetition = null;
        await loadWeeksGrid('#my-weeks', showMyWeek);
        tg.BackButton.show();
    }

    function closeMyPredictionsNav() {
        resetProfileHomeView(false);
    }

    function renderProfileTeamList(container, rows) {
        container.innerHTML = '';
        if (!rows || !rows.length) {
            container.innerHTML = '<li class="empty-state">Пока нет данных</li>';
            return;
        }
        rows.forEach((row) => {
            const li = document.createElement('li');
            const hasAvg = row.avgPoints != null && row.matches > 0;
            li.className = 'profile-team-row' + (hasAvg ? '' : ' muted');
            const logo = row.logo
                ? '<img class="profile-team-logo" src="' + escapeHtml(row.logo) + '" alt="">'
                : '<span class="profile-team-logo"></span>';
            let avgLabel = '—';
            if (hasAvg) {
                const avg = row.avgPoints;
                avgLabel = (avg > 0 ? '+' : '') + String(avg);
            }
            li.innerHTML =
                logo +
                '<div class="profile-team-main">' +
                '<div class="profile-team-code">' + escapeHtml(row.teamCode) + '</div>' +
                '<div class="profile-team-sub">' + escapeHtml(hasAvg ? (row.matches + ' матч.') : 'нет матчей') + '</div>' +
                '</div>' +
                '<div class="profile-team-pts">' + escapeHtml(avgLabel) + '</div>';
            li.title = row.hint || '';
            li.addEventListener('click', () => openProfileTeamModal(row.teamCode));
            container.appendChild(li);
        });
    }

    function renderProfileStats(data) {
        $('#profile-login').textContent = data.login || 'Профиль';
        $('#profile-week-label').textContent = data.weekLabel || ('Сезон ' + data.season);
        $('#profile-meta').textContent =
            'Сезон ' + (data.seasonPoints ?? 0) + ' очк. · тур ' + (data.currentWeekPoints ?? 0) + ' очк.' +
            (data.predictedFinished ? ' · ' + data.predictedFinished + ' матч. с прогнозом' : '');

        const bonus = $('#profile-bonus-chip');
        if (data.bonusMatchLabel) {
            bonus.classList.remove('hidden');
            bonus.innerHTML = 'Бонус этого тура: <strong>' + escapeHtml(data.bonusMatchLabel) + '</strong>';
        } else {
            bonus.classList.add('hidden');
            bonus.textContent = '';
        }

        const highlights = $('#profile-highlights');
        highlights.innerHTML = '';
        (data.highlights || []).forEach((h) => {
            const cell = document.createElement('div');
            cell.className = 'team-stat-cell';
            cell.title = h.hint || '';
            cell.innerHTML =
                '<span class="team-stat-label">' + escapeHtml(h.label) + '</span>' +
                '<span class="team-stat-value">' + escapeHtml(h.value) + '</span>';
            highlights.appendChild(cell);
        });

        const breakdown = $('#profile-breakdown');
        breakdown.innerHTML = '';
        (data.breakdown || []).forEach((row) => {
            const el = document.createElement('div');
            el.className = 'profile-breakdown-row';
            const width = parsePercentWidth(row.percent);
            el.innerHTML =
                '<div class="profile-breakdown-top">' +
                '<span class="profile-breakdown-label">' + escapeHtml(row.label) + '</span>' +
                '<span class="profile-breakdown-value">' + escapeHtml(row.count + ' · ' + row.percent) + '</span>' +
                '</div>' +
                '<div class="profile-breakdown-bar"><span style="width:' + width + '%"></span></div>' +
                '<p class="profile-breakdown-desc">' + escapeHtml(row.description || '') + '</p>';
            breakdown.appendChild(el);
        });

        const teamsSection = $('#profile-teams-section');
        const teams = data.teams || [];
        teamsSection.classList.toggle('hidden', !teams.length);
        if (teams.length) {
            renderProfileTeamList($('#profile-teams-list'), teams);
        }

        const habitsSection = $('#profile-habits-section');
        const habits = $('#profile-habits');
        habits.innerHTML = '';
        const habitRows = data.habits || [];
        habitsSection.classList.toggle('hidden', !habitRows.length);
        habitRows.forEach((h) => {
            const el = document.createElement('div');
            el.className = 'profile-habit-row';
            el.innerHTML =
                '<div class="profile-habit-top">' +
                '<span class="profile-habit-label">' + escapeHtml(h.label) + '</span>' +
                '<span class="profile-habit-value">' + escapeHtml(h.value) + '</span>' +
                '</div>' +
                '<p class="profile-habit-desc">' + escapeHtml(h.description || '') + '</p>';
            habits.appendChild(el);
        });

        const weeksSection = $('#profile-weeks-section');
        const weeks = $('#profile-weeks');
        weeks.innerHTML = '';
        const weekBits = [];
        if (data.bestWeek) {
            weekBits.push({
                label: 'Лучший тур',
                value: data.bestWeek.weekId + ' · ' + data.bestWeek.points + ' очк.',
                description: data.bestWeek.description
            });
        }
        if (data.worstWeek && (!data.bestWeek || data.worstWeek.weekId !== data.bestWeek.weekId || data.worstWeek.points !== data.bestWeek.points)) {
            weekBits.push({
                label: 'Слабый тур',
                value: data.worstWeek.weekId + ' · ' + data.worstWeek.points + ' очк.',
                description: data.worstWeek.description
            });
        }
        weekBits.push({
            label: 'Бонус-матчи',
            value: data.bonusMatchCount
                ? (data.bonusMatchCount + (data.bonusAvgPoints != null ? ' · ср. ' + data.bonusAvgPoints : ''))
                : 'пока нет',
            description: data.bonusHint || ''
        });
        weekBits.push({
            label: 'Кубковые матчи',
            value: data.cupMatchCount
                ? (data.cupMatchCount + (data.cupAvgPoints != null ? ' · ср. ' + data.cupAvgPoints : ''))
                : 'пока нет',
            description: data.cupHint || ''
        });
        weeksSection.classList.remove('hidden');
        weekBits.forEach((h) => {
            const el = document.createElement('div');
            el.className = 'profile-habit-row';
            el.innerHTML =
                '<div class="profile-habit-top">' +
                '<span class="profile-habit-label">' + escapeHtml(h.label) + '</span>' +
                '<span class="profile-habit-value">' + escapeHtml(String(h.value)) + '</span>' +
                '</div>' +
                '<p class="profile-habit-desc">' + escapeHtml(h.description || '') + '</p>';
            weeks.appendChild(el);
        });
    }

    async function loadProfileStats() {
        const data = await api('/profile/stats');
        renderProfileStats(data);
        playEntrance($('#profile-home'));
        state.profileStatsLoaded = true;
    }

    function renderCupCompetitionsGrid(containerId, cups, onSelect, onBack) {
        const container = $(containerId);
        if (!container) return;
        container.innerHTML = '';
        if (onBack) {
            const back = document.createElement('button');
            back.type = 'button';
            back.className = 'back-link';
            back.innerHTML = '&#8592; Назад';
            back.addEventListener('click', onBack);
            container.appendChild(back);
        }
        if (!cups.length) {
            const empty = document.createElement('div');
            empty.className = 'empty-state';
            empty.textContent = 'Актуальных кубковых матчей нет';
            container.appendChild(empty);
            return;
        }
        const title = document.createElement('div');
        title.className = 'cup-section-title';
        title.textContent = 'Кубковые турниры';
        container.appendChild(title);
        const list = document.createElement('div');
        list.className = 'cup-card-list';
        cups.forEach(c => {
            const key = competitionCssKey(c.competition);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cup-card cup-' + key + (c.hasPredictions ? ' has-predictions' : '');
            btn.innerHTML =
                '<span class="cup-card-accent" aria-hidden="true"></span>' +
                '<span class="cup-card-body">' +
                '<span class="cup-card-label">' + escapeHtml(c.label || competitionShort(c.competition)) + '</span>' +
                '</span>' +
                '<span class="cup-card-chevron" aria-hidden="true">›</span>';
            btn.addEventListener('click', () => onSelect(c));
            list.appendChild(btn);
        });
        container.appendChild(list);
    }

    async function showPredictCups(preloaded) {
        const cups = preloaded || await api('/cups');
        $('#predict-weeks').classList.add('hidden');
        $('#predict-matches').classList.add('hidden');
        const grid = $('#predict-cups');
        grid.classList.remove('hidden');
        grid.classList.add('cup-panel');
        state.predictCupsOpened = true;
        state.predictWeekOpened = false;
        state.predictCupCompetition = null;
        renderCupCompetitionsGrid('#predict-cups', cups, showPredictCupCompetition, () => {
            closePredictCupNav();
            tg.BackButton.hide();
        });
        tg.BackButton.show();
    }

    async function showPredictCupCompetition(comp) {
        state.predictCupCompetition = comp.competition;
        $('#predict-cups').classList.add('hidden');
        const block = $('#predict-matches');
        block.classList.remove('hidden');
        state.predictWeekOpened = true;
        block.dataset.weekId = '';
        block.dataset.competition = comp.competition;
        $('#predict-week-title').textContent = comp.label || competitionShort(comp.competition);
        const list = $('#predict-match-list');
        list.innerHTML = '';
        try {
            const matches = await api('/cups/' + encodeURIComponent(comp.competition) + '/matches');
            const ordered = sortMatchesByKickoff(matches || []);
            if (!ordered.length) {
                list.innerHTML = '<li class="empty-state">Матчей нет</li>';
            } else {
                ordered.forEach(m => list.appendChild(renderMatchItem(m, openScoreModal)));
            }
        } catch (e) {
            list.innerHTML = '<li class="empty-state">' + escapeHtml(e.message || 'Ошибка') + '</li>';
        }
        tg.BackButton.show();
    }

    async function showMyCups(preloaded) {
        const cups = preloaded || await api('/cups');
        const home = $('#profile-home');
        if (home) home.classList.add('hidden');
        $('#my-weeks').classList.add('hidden');
        $('#my-predictions').classList.add('hidden');
        const grid = $('#my-cups');
        grid.classList.remove('hidden');
        grid.classList.add('cup-panel');
        state.myCupsOpened = true;
        state.myWeekOpened = false;
        state.myCupCompetition = null;
        state.myPredictionsNavOpened = true;
        renderCupCompetitionsGrid('#my-cups', cups, showMyCupCompetition, () => {
            closeMyCupNav();
        });
        tg.BackButton.show();
    }

    async function showMyCupCompetition(comp) {
        state.myCupCompetition = comp.competition;
        $('#my-cups').classList.add('hidden');
        const block = $('#my-predictions');
        block.classList.remove('hidden');
        state.myWeekOpened = true;
        block.dataset.weekId = '';
        block.dataset.competition = comp.competition;
        const card = $('#my-review-card');
        const list = $('#my-review-list');
        const title = $('#my-review-title');
        card.classList.remove('hidden');
        title.textContent = (comp.label || competitionShort(comp.competition)) + ' · …';
        list.innerHTML = '';
        try {
            const data = await api('/cups/' + encodeURIComponent(comp.competition) + '/review');
            title.textContent = (data.label || competitionShort(comp.competition)) + ' · ' + data.totalPoints + ' очк.';
            if (!data.items.length) {
                list.innerHTML = '<li class="empty-state">Нет матчей</li>';
            } else {
                data.items.forEach((item) => {
                    const li = document.createElement('li');
                    li.className = 'list-item review-item';
                    li.style.cursor = 'default';
                    const actual = (item.homeScore ?? '-') + ':' + (item.awayScore ?? '-')
                        + (item.scoreNote ? ' (' + escapeHtml(item.scoreNote) + ')' : '');
                    const pred = item.hasPrediction
                        ? ((item.predictHome ?? '-') + ':' + (item.predictAway ?? '-'))
                        : '—';
                    const pts = item.points == null ? '—' : String(item.points);
                    li.innerHTML =
                        '<div class="list-item-main">' +
                        '<div class="list-item-title">' + escapeHtml(item.homeCode) + ' — ' + escapeHtml(item.awayCode) + '</div>' +
                        '<div class="list-item-sub">факт ' + actual + ' · прогноз ' + pred + '</div>' +
                        '</div>' +
                        '<span class="pts">' + pts + '</span>';
                    list.appendChild(li);
                });
            }
        } catch (e) {
            title.textContent = comp.label || competitionShort(comp.competition);
            list.innerHTML = '<li class="empty-state">' + escapeHtml(e.message || 'Ошибка') + '</li>';
        }
        tg.BackButton.show();
    }

    function closePredictCupNav() {
        $('#predict-matches').classList.add('hidden');
        $('#predict-cups').classList.add('hidden');
        $('#predict-weeks').classList.remove('hidden');
        state.predictWeekOpened = false;
        state.predictCupsOpened = false;
        state.predictCupCompetition = null;
    }

    function closeMyCupNav() {
        $('#my-predictions').classList.add('hidden');
        $('#my-cups').classList.add('hidden');
        $('#my-weeks').classList.remove('hidden');
        const review = $('#my-review-card');
        if (review) review.classList.add('hidden');
        state.myWeekOpened = false;
        state.myCupsOpened = false;
        state.myCupCompetition = null;
        state.myPredictionsNavOpened = true;
        tg.BackButton.show();
    }

    function showPredictWeek(weekId) {
        $('#predict-weeks').classList.add('hidden');
        const block = $('#predict-matches');
        block.classList.remove('hidden');
        state.predictWeekOpened = true;
        block.dataset.weekId = weekId;
        loadPredictMatches(weekId, true);
        tg.BackButton.show();
    }

    function showMyWeek(weekId) {
        const home = $('#profile-home');
        if (home) home.classList.add('hidden');
        $('#my-weeks').classList.add('hidden');
        const block = $('#my-predictions');
        block.classList.remove('hidden');
        state.myWeekOpened = true;
        state.myPredictionsNavOpened = true;
        block.dataset.weekId = weekId;
        delete block.dataset.competition;
        loadMyPredictions(weekId, true);
        tg.BackButton.show();
    }

    function bindEvents() {
        $$('.nav-btn').forEach(btn => {
            btn.addEventListener('click', () => showScreen(btn.dataset.screen));
        });

        window.addEventListener('resize', () => {
            if (state.chartLoaded) loadPointsChart().catch(() => {});
        });

        $$('.segmented-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                $$('.segmented-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const mode = btn.dataset.leaderboard;
                state.leaderboardMode = mode || '';
                if (mode === 'current' && state.currentWeekId) {
                    await loadLeaderboard(state.currentWeekId);
                } else {
                    await loadLeaderboard(null);
                }
            });
        });

        $('#predict-back-weeks').addEventListener('click', () => {
            if (state.predictCupCompetition) {
                $('#predict-matches').classList.add('hidden');
                $('#predict-cups').classList.remove('hidden');
                state.predictWeekOpened = false;
                state.predictCupCompetition = null;
                tg.BackButton.show();
                return;
            }
            if (state.predictCupsOpened) {
                closePredictCupNav();
                tg.BackButton.hide();
                return;
            }
            $('#predict-matches').classList.add('hidden');
            $('#predict-weeks').classList.remove('hidden');
            state.predictWeekOpened = false;
            tg.BackButton.hide();
        });

        $('#my-back-weeks').addEventListener('click', () => {
            if (state.myCupCompetition) {
                $('#my-predictions').classList.add('hidden');
                $('#my-cups').classList.remove('hidden');
                const review = $('#my-review-card');
                if (review) review.classList.add('hidden');
                state.myWeekOpened = false;
                state.myCupCompetition = null;
                tg.BackButton.show();
                return;
            }
            if (state.myCupsOpened) {
                closeMyCupNav();
                return;
            }
            if (state.myWeekOpened) {
                $('#my-predictions').classList.add('hidden');
                $('#my-weeks').classList.remove('hidden');
                const review = $('#my-review-card');
                if (review) review.classList.add('hidden');
                state.myWeekOpened = false;
                tg.BackButton.show();
                return;
            }
            closeMyPredictionsNav();
        });

        const profileOpenPredictions = $('#profile-open-predictions');
        if (profileOpenPredictions) {
            profileOpenPredictions.addEventListener('click', () => {
                openMyPredictionsNav().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const profileOpenAdmin = $('#profile-open-admin');
        if (profileOpenAdmin) {
            profileOpenAdmin.addEventListener('click', () => {
                openAdminPanel().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminModalClose = $('#admin-modal-close');
        if (adminModalClose) adminModalClose.addEventListener('click', closeAdminPanel);
        document.querySelectorAll('.admin-tab').forEach((btn) => {
            btn.addEventListener('click', () => adminSetTab(btn.dataset.adminTab));
        });
        const adminVisualWeek = $('#admin-visual-week');
        if (adminVisualWeek) {
            adminVisualWeek.addEventListener('change', () => {
                state.admin.visual.weekId = parseInt(adminVisualWeek.value, 10);
                adminVisualLoadMatches().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualMatchesReload = $('#admin-visual-matches-reload');
        if (adminVisualMatchesReload) {
            adminVisualMatchesReload.addEventListener('click', () => {
                adminVisualLoadMatches().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualCupsReload = $('#admin-visual-cups-reload');
        if (adminVisualCupsReload) {
            adminVisualCupsReload.addEventListener('click', () => {
                adminVisualLoadCups().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualMatchSave = $('#admin-visual-match-save');
        if (adminVisualMatchSave) {
            adminVisualMatchSave.addEventListener('click', () => {
                adminVisualSaveMatch().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualMatchCancel = $('#admin-visual-match-cancel');
        if (adminVisualMatchCancel) adminVisualMatchCancel.addEventListener('click', adminVisualCloseEditor);
        const adminVisualPredSave = $('#admin-visual-pred-save');
        if (adminVisualPredSave) {
            adminVisualPredSave.addEventListener('click', () => {
                adminVisualSavePrediction().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualPredDelete = $('#admin-visual-pred-delete');
        if (adminVisualPredDelete) {
            adminVisualPredDelete.addEventListener('click', () => {
                adminVisualDeletePrediction().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminVisualPredCancel = $('#admin-visual-pred-cancel');
        if (adminVisualPredCancel) adminVisualPredCancel.addEventListener('click', adminVisualClosePredEditor);
        const adminPredReload = $('#admin-pred-reload');
        if (adminPredReload) {
            adminPredReload.addEventListener('click', () => {
                adminVisualLoadPredictions().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredScope = $('#admin-pred-scope');
        if (adminPredScope) {
            adminPredScope.addEventListener('change', () => {
                adminVisualLoadPredictions().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredWeek = $('#admin-pred-week');
        if (adminPredWeek) {
            adminPredWeek.addEventListener('change', () => {
                state.admin.visual.predWeekId = parseInt(adminPredWeek.value, 10);
                adminVisualLoadPredictions().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredUserFilter = $('#admin-pred-user-filter');
        if (adminPredUserFilter) {
            adminPredUserFilter.addEventListener('change', () => {
                adminVisualLoadPredictions().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredAdd = $('#admin-pred-add');
        if (adminPredAdd) {
            adminPredAdd.addEventListener('click', () => {
                adminVisualBeginAddPrediction().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredAddGo = $('#admin-pred-add-go');
        if (adminPredAddGo) {
            adminPredAddGo.addEventListener('click', () => {
                adminVisualConfirmAddPrediction().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminPredAddCancel = $('#admin-pred-add-cancel');
        if (adminPredAddCancel) adminPredAddCancel.addEventListener('click', () => {
            $('#admin-pred-add-toolbar').classList.add('hidden');
        });
        const adminReload = $('#admin-reload');
        if (adminReload) {
            adminReload.addEventListener('click', () => {
                adminLoadColumnsAndRows().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminTableSelect = $('#admin-table-select');
        if (adminTableSelect) {
            adminTableSelect.addEventListener('change', () => {
                state.admin.tableId = adminTableSelect.value;
                state.admin.offset = 0;
                adminLoadColumnsAndRows().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminSearch = $('#admin-search');
        if (adminSearch) {
            adminSearch.addEventListener('change', () => {
                state.admin.query = adminSearch.value.trim();
                state.admin.offset = 0;
                adminLoadRows().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminNewRow = $('#admin-new-row');
        if (adminNewRow) {
            adminNewRow.addEventListener('click', () => adminOpenEditor({}, true));
        }
        const adminSave = $('#admin-save-row');
        if (adminSave) {
            adminSave.addEventListener('click', () => {
                adminSaveRow().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminDelete = $('#admin-delete-row');
        if (adminDelete) {
            adminDelete.addEventListener('click', () => {
                adminDeleteRow().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminCancelEdit = $('#admin-cancel-edit');
        if (adminCancelEdit) adminCancelEdit.addEventListener('click', adminCloseEditor);
        const adminPrev = $('#admin-prev');
        if (adminPrev) {
            adminPrev.addEventListener('click', () => {
                state.admin.offset = Math.max(0, state.admin.offset - state.admin.limit);
                adminLoadRows().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }
        const adminNext = $('#admin-next');
        if (adminNext) {
            adminNext.addEventListener('click', () => {
                state.admin.offset += state.admin.limit;
                adminLoadRows().catch((e) => showToast(e.message || 'Ошибка', 'error'));
            });
        }

        $('#modal-close').addEventListener('click', closeScoreModal);
        const recommenderToggle = $('#betting-recommender-toggle');
        if (recommenderToggle) {
            recommenderToggle.addEventListener('change', () => {
                setBettingRecommender(recommenderToggle.checked).catch(() => {});
            });
        }
        const recommenderRefresh = $('#betting-recommender-refresh');
        if (recommenderRefresh) {
            recommenderRefresh.addEventListener('click', () => {
                refreshBettingRecommendations().catch(() => {});
            });
        }
        const recommendationOpen = $('#modal-recommendation-open');
        if (recommendationOpen) {
            recommendationOpen.addEventListener('click', openAiModal);
        }
        const aiHeatSection = $('#ai-modal-heatmap-section');
        if (aiHeatSection) aiHeatSection.addEventListener('click', onAiHeatmapInteraction);
        const aiModalClose = $('#ai-modal-close');
        if (aiModalClose) {
            aiModalClose.addEventListener('click', () => closeAiModal());
        }
        $('#live-modal-close').addEventListener('click', closeLiveMatchModal);
        $('#modal-delete').addEventListener('click', deletePrediction);
        $('#team-modal-close').addEventListener('click', closeTeamModal);
        $('#profile-team-modal-close').addEventListener('click', closeProfileTeamModal);
        $('#h2h-modal-close').addEventListener('click', closeH2hModal);
        const weekReviewModal = $('#week-review-modal');
        if (weekReviewModal) {
            $('#week-review-modal-close').addEventListener('click', closeWeekReviewModal);
            weekReviewModal.addEventListener('click', (e) => {
                if (e.target === weekReviewModal) closeWeekReviewModal();
            });
        }
        wireMatchHeaderTeamTaps();
        const playerModalClose = $('#player-modal-close');
        if (playerModalClose) playerModalClose.addEventListener('click', closePlayerModal);
        const playerModal = $('#player-modal');
        if (playerModal) {
            playerModal.addEventListener('click', (e) => {
                if (e.target === playerModal) closePlayerModal();
            });
        }
        document.querySelectorAll('.formation-tab').forEach((tab) => {
            tab.addEventListener('click', () => {
                if (tab.disabled) return;
                state.formationSide = tab.dataset.side || 'home';
                renderActiveFormation();
            });
        });
        const livePitch = $('#modal-live-pitch');
        if (livePitch) {
            livePitch.addEventListener('click', () => {
                if (!isLiveModalOpen()) return;
                if (state.livePitchStatsOpened) {
                    hideLivePitchStatsOverlay();
                } else {
                    showLivePitchStatsOverlay();
                }
            });
        }

        tg.BackButton.onClick(() => {
            if (state.adminPanelOpened) {
                closeAdminPanel();
                return;
            }
            if (playerModal && !playerModal.classList.contains('hidden')) {
                closePlayerModal();
                return;
            }
            if (state.aiModalOpened) {
                closeAiModal();
                return;
            }
            if (state.weekReviewModalOpened) {
                closeWeekReviewModal();
                return;
            }
            if (state.h2hModalOpened) {
                closeH2hModal();
                return;
            }
            if (state.teamModalOpened) {
                closeTeamModal();
                return;
            }
            if (state.profileTeamModalOpened) {
                closeProfileTeamModal();
                return;
            }
            if (isLiveModalOpen()) {
                closeLiveMatchModal();
                return;
            }
            if (!$('#score-modal').classList.contains('hidden')) {
                closeScoreModal();
                return;
            }
            if (state.predictWeekOpened && state.predictCupCompetition) {
                $('#predict-matches').classList.add('hidden');
                $('#predict-cups').classList.remove('hidden');
                state.predictWeekOpened = false;
                state.predictCupCompetition = null;
                tg.BackButton.show();
                return;
            }
            if (state.predictCupsOpened) {
                closePredictCupNav();
                tg.BackButton.hide();
                return;
            }
            if (state.predictWeekOpened) {
                $('#predict-matches').classList.add('hidden');
                $('#predict-weeks').classList.remove('hidden');
                state.predictWeekOpened = false;
                tg.BackButton.hide();
                return;
            }
            if (state.myWeekOpened && state.myCupCompetition) {
                $('#my-predictions').classList.add('hidden');
                $('#my-cups').classList.remove('hidden');
                const review = $('#my-review-card');
                if (review) review.classList.add('hidden');
                state.myWeekOpened = false;
                state.myCupCompetition = null;
                tg.BackButton.show();
                return;
            }
            if (state.myCupsOpened) {
                closeMyCupNav();
                return;
            }
            if (state.myWeekOpened) {
                $('#my-predictions').classList.add('hidden');
                $('#my-weeks').classList.remove('hidden');
                const review = $('#my-review-card');
                if (review) review.classList.add('hidden');
                state.myWeekOpened = false;
                tg.BackButton.show();
                return;
            }
            if (state.myPredictionsNavOpened) {
                closeMyPredictionsNav();
                return;
            }
            tg.BackButton.hide();
        });
    }

    async function init() {
        reportClientLog('INFO', 'init.start', 'hasTelegramWebApp=' + hasTelegramWebApp + ', isLocalDev=' + isLocalDev);
        if (!tg.initData && !isLocalDev) {
            $('#user-greeting').textContent = 'Откройте через Telegram';
            showToast('Приложение работает только внутри Telegram', 'error');
            reportClientLog('WARN', 'init.noTelegramContext', 'initData is empty outside local dev');
            return;
        }

        try {
            bindEvents();
            initThemeControls();
            if (isLocalDev && !tg.initData) {
                $('#user-greeting').textContent = 'Локальный режим (dev)';
                document.getElementById('app-title').textContent = 'EPL Predictions [dev]';
            }
            await loadProfile();
            await loadLiveEventTranslations();
            await Promise.all([
                loadHomeLiveModule(),
                refreshLeaderboardByMode(),
                loadStandings(),
                loadPointsChart(),
                loadWeeksGrid('#predict-weeks', showPredictWeek),
                loadWeeksGrid('#my-weeks', showMyWeek)
            ]);
            startTodayPolling();
            reportClientLog('INFO', 'init.success', 'miniapp ready');
        } catch (e) {
            showToast(e.message, 'error');
            $('#user-greeting').textContent = e.message;
            const stack = e && e.stack ? e.stack : '-';
            reportClientLog('ERROR', 'init.failed', (e && e.message ? e.message : 'unknown') + ' stack=' + stack);
        }
    }

    init();
})();
