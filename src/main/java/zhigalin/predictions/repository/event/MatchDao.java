package zhigalin.predictions.repository.event;

import javax.sql.DataSource;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import zhigalin.predictions.model.event.Match;
import zhigalin.predictions.model.event.MatchOdds;
import zhigalin.predictions.model.football.Standing;
import zhigalin.predictions.panic.PanicSender;
import zhigalin.predictions.util.DaoUtil;

@Repository
public class MatchDao {

    @Value("${spring.datasource.url}")
    private String dbUrl;

    @Value("${spring.datasource.username}")
    private String dbUsername;

    @Value("${spring.datasource.password}")
    private String dbPassword;

    private final DataSource dataSource;
    private final JdbcTemplate jdbcTemplate;
    private final NamedParameterJdbcTemplate namedParameterJdbcTemplate;
    private final Logger serverLogger = LoggerFactory.getLogger("server");
    private final PanicSender panicSender;
    private final Set<String> processedMatches = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private final ConcurrentLinkedQueue<String> notificationQueue = new ConcurrentLinkedQueue<>();
    private final ObjectMapper mapper;
    private final ExecutorService executorService = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isProcessing = new AtomicBoolean(false);

    public MatchDao(DataSource dataSource, PanicSender panicSender, ObjectMapper objectMapper) {
        this.dataSource = dataSource;
        this.namedParameterJdbcTemplate = new NamedParameterJdbcTemplate(dataSource);
        this.jdbcTemplate = new JdbcTemplate(dataSource);
        this.panicSender = panicSender;
        this.mapper = objectMapper;
    }

    private Connection createListenConnection() throws SQLException {
        String listenUrl = dbUrl.contains("?") ? dbUrl.substring(0, dbUrl.indexOf('?')) : dbUrl;
        Properties props = new Properties();
        props.setProperty("user", dbUsername);
        props.setProperty("password", dbPassword);
        props.setProperty("socketTimeout", "0");
        props.setProperty("connectTimeout", "10");
        return DriverManager.getConnection(listenUrl, props);
    }

    public void save(List<Match> matches) {
        String sql = """
                INSERT INTO match (id, week_id, home_team_id, away_team_id, home_score, away_score, status, result, starts_at)
                VALUES (:publicId, :weekId, :homeId, :awayId, :homeScore, :awayScore, :status, :result, :date)
                ON CONFLICT ON CONSTRAINT unique_match DO NOTHING
                """;

        List<MapSqlParameterSource> batchParameters = new ArrayList<>();

        for (Match match : matches) {
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("publicId", match.getId());
            parameters.addValue("weekId", match.getWeekId());
            parameters.addValue("homeId", match.getHomeTeamId());
            parameters.addValue("awayId", match.getAwayTeamId());
            parameters.addValue("homeScore", match.getHomeScore());
            parameters.addValue("awayScore", match.getAwayScore());
            parameters.addValue("status", match.getStatus());
            parameters.addValue("result", match.getResult());
            parameters.addValue("date", match.getStartsAt());
            batchParameters.add(parameters);
        }

        try {
            namedParameterJdbcTemplate.batchUpdate(sql, batchParameters.toArray(new MapSqlParameterSource[0]));
            serverLogger.info("All matches saved to database");
        } catch (Exception e) {
            panicSender.sendPanic("Error saving matches batch", e);
            serverLogger.error("Batch save failed: {}", e.getMessage());
        }
    }

    public void updateMatches(List<Match> matches) {
        String sql = """
                UPDATE match
                SET home_score = :homeScore,
                    away_score = :awayScore,
                    ht_home = :htHome,
                    ht_away = :htAway,
                    result = :result,
                    starts_at = :date,
                    status = :status,
                    espn_id = :espnId,
                    finished_at = COALESCE(:finishedAt, finished_at)
                WHERE id = :publicId
                """;

        List<MapSqlParameterSource> batchParameters = new ArrayList<>();

        for (Match match : matches) {
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("homeScore", match.getHomeScore());
            parameters.addValue("awayScore", match.getAwayScore());
            parameters.addValue("htHome", match.getHtHome());
            parameters.addValue("htAway", match.getHtAway());
            parameters.addValue("result", match.getResult());
            parameters.addValue("status", match.getStatus());
            parameters.addValue("publicId", match.getId());
            parameters.addValue("date", match.getStartsAt());
            parameters.addValue("espnId", match.getEspnId());
            parameters.addValue("finishedAt", match.getFinishedAt());
            batchParameters.add(parameters);
        }

        try {
            namedParameterJdbcTemplate.batchUpdate(sql, batchParameters.toArray(new MapSqlParameterSource[0]));
        } catch (Exception e) {
            panicSender.sendPanic("Error updating matches batch", e);
            serverLogger.error("Batch update failed: {}", e.getMessage());
        }
    }

    public Match findById(int publicId) {
        try {
            String sql = """
                    SELECT * FROM match WHERE id = :publicId
                    ORDER BY starts_at DESC
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("publicId", publicId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding match by public id", e);
            serverLogger.error(e.getMessage());
            return null;
        }
    }

    public List<Match> findAllTodayMatches() {
        return findAllMatchesByDate(java.time.LocalDate.now());
    }

    public List<Match> findAllTodayOrLiveMatches() {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE CAST(starts_at AS DATE) = :date
                       OR (status IS NOT NULL
                           AND LOWER(status) NOT IN ('ns', 'pst', 'tbd', 'ft', 'aet', 'pen',
                                                     'canc', 'abd', 'awrd', 'wo'))
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource(
                    "date", java.time.LocalDate.now(zhigalin.predictions.util.AppTimeZones.DISPLAY));
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding today or live matches", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAllMatchesByDate(java.time.LocalDate date) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE CAST(starts_at AS DATE) = :date
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource("date", date);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding matches by date", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAllMatchesInTheNextMinutes(int minutes) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE starts_at BETWEEN :from AND :to
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            LocalDateTime now = LocalDateTime.now();
            parameters.addValue("from", now);
            parameters.addValue("to", now.plusMinutes(minutes));
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all matches in the next minutes", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAllByWeekIdOrderByLocalDateTime(int weekId) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE week_id = :weekId
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("weekId", weekId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all matches by week id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAll() {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> jdbcTemplate.query(sql, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all matches", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public Match findMatchByTeamsPublicId(int homePublicId, int awayPublicId) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE home_team_id = :homePublicId AND away_team_id = :awayPublicId
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("homePublicId", homePublicId);
            parameters.addValue("awayPublicId", awayPublicId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding match by teams public id", e);
            serverLogger.error(e.getMessage());
            return null;
        }
    }

    public List<Match> findAllByTeamPublicId(int teamPublicId) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE home_team_id = :teamPublicId OR away_team_id = :teamPublicId
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("teamPublicId", teamPublicId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding match by team public id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findLastFinishedByTeamPublicId(int teamPublicId, int limit) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE (home_team_id = :teamPublicId OR away_team_id = :teamPublicId)
                      AND result IS NOT NULL
                    ORDER BY starts_at DESC, id DESC
                    LIMIT :limit
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("teamPublicId", teamPublicId);
            parameters.addValue("limit", limit);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding last finished matches by team", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findNextByTeamPublicId(int teamPublicId, int limit) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE (home_team_id = :teamPublicId OR away_team_id = :teamPublicId)
                      AND starts_at > :now
                    ORDER BY starts_at, id
                    LIMIT :limit
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("teamPublicId", teamPublicId);
            parameters.addValue("now", LocalDateTime.now());
            parameters.addValue("limit", limit);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding next matches by team", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public boolean hasPostponedMatches() {
        try {
            String sql = "SELECT EXISTS (SELECT 1 FROM match WHERE status = 'pst')";
            Boolean exists = jdbcTemplate.queryForObject(sql, Boolean.class);
            return Boolean.TRUE.equals(exists);
        } catch (Exception e) {
            panicSender.sendPanic("Error checking postponed matches", e);
            serverLogger.error(e.getMessage());
            return false;
        }
    }

    public boolean hasFinishedSince(LocalDateTime since) {
        try {
            String sql = "SELECT EXISTS (SELECT 1 FROM match WHERE status = 'ft' AND finished_at >= :since)";
            Boolean exists = namedParameterJdbcTemplate.queryForObject(
                    sql, new MapSqlParameterSource("since", since), Boolean.class);
            return Boolean.TRUE.equals(exists);
        } catch (Exception e) {
            panicSender.sendPanic("Error checking recently finished matches", e);
            serverLogger.error(e.getMessage());
            return false;
        }
    }

    public List<Match> findFinishedMatches() {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE status = 'ft'
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> jdbcTemplate.query(sql, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding finished matches", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findPastNonPostponedMatches() {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE status <> 'pst'
                      AND starts_at < :now
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource("now", LocalDateTime.now());
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding past non-postponed matches", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAllBetweenToDates(LocalDateTime from, LocalDateTime to) {
        try {
            String sql = """
                    SELECT *
                    FROM match
                    WHERE starts_at > :from AND starts_at < :to
                      AND status <> 'pst'
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource parameters = new MapSqlParameterSource();
            parameters.addValue("from", from);
            parameters.addValue("to", to);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, parameters, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding matches between dates", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Match> findAllByCurrentWeek() {
        try {
            String sql = """
                    SELECT match.*
                    FROM match JOIN weeks w ON match.week_id = w.id
                    WHERE w.is_current is TRUE
                    ORDER BY match.starts_at, match.id
                    """;
            return DaoUtil.getNullableResult(() -> jdbcTemplate.query(sql, new MatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all matches by current week", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Standing> getStandings() {
        return queryStandings("m.status NOT IN ('ns', 'pst')");
    }

    /** Standings from finished matches only — baseline for live position deltas. */
    public List<Standing> getStandingsFinishedOnly() {
        return queryStandings("m.status IN ('ft', 'aet', 'pen', 'awrd', 'wo')");
    }

    private List<Standing> queryStandings(String matchStatusFilter) {
        try {
            String sql = """
                    WITH MatchResults AS (
                        SELECT
                            m.home_team_id AS team_id,
                            m.away_team_id AS opponent_team_id,
                            m.home_score AS team_score,
                            m.away_score AS opponent_score
                        FROM match m
                        WHERE %s
                        UNION ALL
                        SELECT
                            m.away_team_id AS team_id,
                            m.home_team_id AS opponent_team_id,
                            m.away_score AS team_score,
                            m.home_score AS opponent_score
                        FROM match m
                        WHERE %s
                    )
                    SELECT
                        team_id,
                        COUNT(*) AS games,
                        SUM(CASE WHEN team_score > opponent_score THEN 1 ELSE 0 END) AS won,
                        SUM(CASE WHEN team_score = opponent_score THEN 1 ELSE 0 END) AS drawn,
                        SUM(CASE WHEN team_score < opponent_score THEN 1 ELSE 0 END) AS lost,
                        SUM(team_score) AS gf,
                        SUM(opponent_score) AS ga,
                        SUM(team_score) - SUM(opponent_score) AS gd,
                        SUM(CASE WHEN team_score > opponent_score THEN 3 ELSE 0 END) +
                        SUM(CASE WHEN team_score = opponent_score THEN 1 ELSE 0 END) AS points
                    FROM MatchResults
                    GROUP BY team_id
                    UNION ALL
                    SELECT
                        team_id, 0, 0, 0, 0, 0, 0, 0, 0
                    FROM (SELECT DISTINCT home_team_id AS team_id FROM match UNION SELECT DISTINCT away_team_id AS team_id FROM match) AS all_teams
                    WHERE team_id NOT IN (SELECT DISTINCT team_id FROM MatchResults)
                    ORDER BY points DESC, gd DESC, gf DESC, team_id
                    """.formatted(matchStatusFilter, matchStatusFilter);
            return DaoUtil.getNullableResult(() -> jdbcTemplate.query(sql, new StandingMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error get standings", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Integer> getPredictableMatchIdsByUserTelegramAndWeek(String telegramId, int weekId) {
        try {
            String sql = """
                        SELECT m.id
                        FROM match m
                        JOIN weeks w ON m.week_id = w.id
                        JOIN predict p ON m.id = p.match_id
                        JOIN users u ON p.user_id = u.id
                        WHERE w.id = :weekId AND u.telegram_id = :telegramId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            params.addValue("weekId", weekId);
            return namedParameterJdbcTemplate.queryForList(sql, params, Integer.class);
        } catch (Exception e) {
            panicSender.sendPanic("Error get predictable match public ids", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Integer> getPredictableTodayMatchIdsByUserTelegram(String telegramId) {
        try {
            String sql = """
                        SELECT m.id
                        FROM match m
                        JOIN predict p ON m.id = p.match_id
                        JOIN users u ON p.user_id = u.id
                        WHERE u.telegram_id = :telegramId
                        AND CAST(m.starts_at AS DATE) = CURRENT_DATE
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            return namedParameterJdbcTemplate.queryForList(sql, params, Integer.class);
        } catch (Exception e) {
            panicSender.sendPanic("Error get predictable today match public ids", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public void updateLiveScoreMessageId(int publicId, Integer messageId) {
        try {
            String sql = """
                    UPDATE match
                    SET live_score_message_id = :messageId
                    WHERE id = :publicId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("publicId", publicId);
            params.addValue("messageId", messageId);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error updating live score message id", e);
            serverLogger.error(e.getMessage());
        }
    }

    public CompletableFuture<Void> listenForMatchUpdates() {
        if (isProcessing.compareAndSet(false, true)) {
            return CompletableFuture.runAsync(() -> {
                int retries = 0;
                int maxRetries = 5;

                while (!Thread.currentThread().isInterrupted() && retries < maxRetries) {
                    try (Connection connection = createListenConnection();
                         Statement stmt = connection.createStatement()) {

                        retries = 0;
                        PGConnection pgConnection = connection.unwrap(PGConnection.class);
                        stmt.execute("LISTEN match_status_update");
                        serverLogger.info("LISTEN connection established");

                        while (!Thread.currentThread().isInterrupted()) {
                            PGNotification[] notifications = pgConnection.getNotifications(1000);
                            if (notifications != null && notifications.length > 0) {
                                serverLogger.info("Received {} notifications", notifications.length);
                                for (PGNotification notification : notifications) {
                                    notificationQueue.add(notification.getParameter());
                                }
                                return;
                            }
                        }

                    } catch (Exception e) {
                        retries++;
                        serverLogger.error("LISTEN connection lost (attempt {}/{}): {}", retries, maxRetries, e.getMessage());
                        if (retries >= maxRetries) {
                            panicSender.sendPanic("Error listening for match updates after " + maxRetries + " retries", e);
                            break;
                        }
                        try {
                            long backoff = Math.min(retries * 5000L, 30000L);
                            Thread.sleep(backoff);
                        } catch (InterruptedException ie) {
                            Thread.currentThread().interrupt();
                        }
                    }
                }
            }, executorService).whenComplete((v, ex) -> isProcessing.set(false));
        } else {
            return CompletableFuture.completedFuture(null);
        }
    }

    public List<Match> processBatch() {
        List<Match> matches = new ArrayList<>();

        while (!notificationQueue.isEmpty()) {
            serverLogger.info("Notification queue not empty");
            String payload = notificationQueue.poll();
            if (processedMatches.add(payload)) {

                try {
                    Match match = mapper.readValue(payload, Match.class);

                    if (!isAlreadyProcessed(match.getId())) {
                        updateLastProcessedAt(match.getId());
                        matches.add(match);
                    }

                } catch (Exception e) {
                    panicSender.sendPanic("Error processBatch", e);
                    serverLogger.error(e.getMessage());
                }
            }
        }

        return matches;
    }

    private boolean isAlreadyProcessed(int publicId) {
        try {
            String sql = """
                    SELECT last_processed_at FROM match WHERE id = :publicId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("publicId", publicId);
            LocalDateTime lastProcessed = namedParameterJdbcTemplate.queryForObject(sql, params, LocalDateTime.class);
            return lastProcessed != null;
        } catch (Exception e) {
            panicSender.sendPanic("Error isAlreadyProcessed", e);
            serverLogger.error(e.getMessage());
            return false;
        }
    }

    /** Lets the FT card go out again when a fixture that was wrongly closed is replayed. */
    public void resetLastProcessedAt(int publicId) {
        try {
            String sql = "UPDATE match SET last_processed_at = NULL WHERE id = :publicId";
            namedParameterJdbcTemplate.update(sql, new MapSqlParameterSource("publicId", publicId));
        } catch (Exception e) {
            panicSender.sendPanic("Error resetLastProcessedAt", e);
            serverLogger.error(e.getMessage());
        }
    }

    private void updateLastProcessedAt(int publicId) {
        try {
            String sql = """
                    UPDATE match SET last_processed_at = NOW() WHERE id = :publicId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("publicId", publicId);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error updateLastProcessedAt", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void saveOdds(
            int publicId,
            double home,
            double draw,
            double away,
            Double overUnder,
            Double homeTotal,
            Double awayTotal
    ) {
        String sql = """
                UPDATE match
                SET odd_home = :home,
                    odd_draw = :draw,
                    odd_away = :away,
                    odd_over_under = :overUnder,
                    odd_home_total = :homeTotal,
                    odd_away_total = :awayTotal
                WHERE id = :publicId
                """;
        MapSqlParameterSource params = new MapSqlParameterSource();
        params.addValue("publicId", publicId);
        params.addValue("home", home);
        params.addValue("draw", draw);
        params.addValue("away", away);
        params.addValue("overUnder", overUnder);
        params.addValue("homeTotal", homeTotal);
        params.addValue("awayTotal", awayTotal);
        try {
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error saveOdds", e);
            serverLogger.error(e.getMessage());
        }
    }

    public MatchOdds findOdds(int publicId) {
        String sql = """
                SELECT odd_home, odd_draw, odd_away,
                       odd_over_under, odd_home_total, odd_away_total
                FROM match
                WHERE id = :publicId
                  AND odd_home IS NOT NULL
                  AND odd_draw IS NOT NULL
                  AND odd_away IS NOT NULL
                """;
        MapSqlParameterSource params = new MapSqlParameterSource();
        params.addValue("publicId", publicId);
        try {
            return namedParameterJdbcTemplate.query(sql, params, rs -> {
                if (!rs.next()) {
                    return null;
                }
                return mapOdds(rs);
            });
        } catch (Exception e) {
            panicSender.sendPanic("Error findOdds", e);
            serverLogger.error(e.getMessage());
            return null;
        }
    }

    public java.util.Map<Integer, MatchOdds> findAllOdds() {
        String sql = """
                SELECT id, odd_home, odd_draw, odd_away,
                       odd_over_under, odd_home_total, odd_away_total
                FROM match
                WHERE odd_home IS NOT NULL
                  AND odd_draw IS NOT NULL
                  AND odd_away IS NOT NULL
                """;
        try {
            return namedParameterJdbcTemplate.query(sql, rs -> {
                java.util.Map<Integer, MatchOdds> odds = new java.util.HashMap<>();
                while (rs.next()) {
                    odds.put(rs.getInt("id"), mapOdds(rs));
                }
                return odds;
            });
        } catch (Exception e) {
            panicSender.sendPanic("Error findAllOdds", e);
            serverLogger.error(e.getMessage());
            return java.util.Map.of();
        }
    }

    private static MatchOdds mapOdds(ResultSet rs) throws SQLException {
        return new MatchOdds(
                rs.getDouble("odd_home"),
                rs.getDouble("odd_draw"),
                rs.getDouble("odd_away"),
                nullableDouble(rs, "odd_over_under"),
                nullableDouble(rs, "odd_home_total"),
                nullableDouble(rs, "odd_away_total")
        );
    }

    private static Double nullableDouble(ResultSet rs, String column) throws SQLException {
        Object value = rs.getObject(column);
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return number.doubleValue();
        }
        return null;
    }

    private static final class MatchMapper implements RowMapper<Match> {
        @Override
        public Match mapRow(ResultSet rs, int rowNum) throws SQLException {
            return Match.builder()
                    .id(rs.getInt("id"))
                    .weekId(rs.getInt("week_id"))
                    .homeTeamId(rs.getInt("home_team_id"))
                    .awayTeamId(rs.getInt("away_team_id"))
                    .homeScore(rs.getInt("home_score"))
                    .awayScore(rs.getInt("away_score"))
                    .htHome((Integer) rs.getObject("ht_home"))
                    .htAway((Integer) rs.getObject("ht_away"))
                    .status(rs.getString("status"))
                    .result(rs.getString("result"))
                    .espnId(rs.getString("espn_id"))
                    .liveScoreMessageId((Integer) rs.getObject("live_score_message_id"))
                    .startsAt(rs.getTimestamp("starts_at").toLocalDateTime())
                    .finishedAt(rs.getTimestamp("finished_at") != null
                            ? rs.getTimestamp("finished_at").toLocalDateTime()
                            : null)
                    .build();
        }
    }

    private static final class StandingMapper implements RowMapper<Standing> {
        @Override
        public Standing mapRow(ResultSet rs, int rowNum) throws SQLException {
            return Standing.builder()
                    .teamId(rs.getInt("team_id"))
                    .games(rs.getInt("games"))
                    .won(rs.getInt("won"))
                    .drawn(rs.getInt("drawn"))
                    .lost(rs.getInt("lost"))
                    .goalsFor(rs.getInt("gf"))
                    .goalsAgainst(rs.getInt("ga"))
                    .points(rs.getInt("points"))
                    .build();
        }
    }
}
