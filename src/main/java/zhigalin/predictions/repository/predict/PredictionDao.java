package zhigalin.predictions.repository.predict;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import zhigalin.predictions.model.event.Match;
import zhigalin.predictions.model.predict.Points;
import zhigalin.predictions.model.predict.Prediction;
import zhigalin.predictions.panic.PanicSender;
import zhigalin.predictions.util.DaoUtil;

@Repository
public class PredictionDao {

    private final DataSource dataSource;
    private final NamedParameterJdbcTemplate namedParameterJdbcTemplate;
    private final JdbcTemplate jdbcTemplate;
    private final Logger serverLogger = LoggerFactory.getLogger("server");
    private final PanicSender panicSender;

    public PredictionDao(DataSource dataSource, PanicSender panicSender) {
        this.dataSource = dataSource;
        this.namedParameterJdbcTemplate = new NamedParameterJdbcTemplate(dataSource);
        this.jdbcTemplate = new JdbcTemplate(dataSource);
        this.panicSender = panicSender;
    }

    public void save(Prediction prediction) {
        try {
            if (prediction.getCupMatchId() != null) {
                String sql = """
                        INSERT INTO predict (user_id, match_id, cup_match_id, home_score, away_score, points)
                        VALUES (:userId, NULL, :cupMatchId, :homeTeamScore, :awayTeamScore, :points)
                        ON CONFLICT (user_id, cup_match_id) WHERE cup_match_id IS NOT NULL DO UPDATE SET
                        home_score = excluded.home_score,
                        away_score = excluded.away_score
                        """;
                MapSqlParameterSource params = new MapSqlParameterSource();
                params.addValue("userId", prediction.getUserId());
                params.addValue("cupMatchId", prediction.getCupMatchId());
                params.addValue("homeTeamScore", prediction.getHomeScore());
                params.addValue("awayTeamScore", prediction.getAwayScore());
                params.addValue("points", prediction.getPoints());
                namedParameterJdbcTemplate.update(sql, params);
                return;
            }
            String sql = """
                    INSERT INTO predict (user_id, match_id, cup_match_id, home_score, away_score, points)
                    VALUES (:userId, :matchId, NULL, :homeTeamScore, :awayTeamScore, :points)
                    ON CONFLICT (user_id, match_id) WHERE match_id IS NOT NULL DO UPDATE SET
                    home_score = excluded.home_score,
                    away_score = excluded.away_score
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("userId", prediction.getUserId());
            params.addValue("matchId", prediction.getMatchId());
            params.addValue("homeTeamScore", prediction.getHomeScore());
            params.addValue("awayTeamScore", prediction.getAwayScore());
            params.addValue("points", prediction.getPoints());
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error saving prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void save(String telegramId, String homeTeam, String awayTeam, int homeTeamScore, int awayTeamScore) {
        try {
            String sql = """
                    WITH user_id AS (
                        SELECT id FROM users WHERE telegram_id = :telegramId
                    ), match_id AS (
                        SELECT id FROM match
                        WHERE home_team_id IN (SELECT id FROM teams WHERE code = :homeTeam)
                        AND away_team_id IN (SELECT id FROM teams WHERE code = :awayTeam)
                    )
                    INSERT INTO predict (user_id, match_id, cup_match_id, home_score, away_score, points)
                    VALUES (
                        (SELECT id FROM user_id),
                        (SELECT id FROM match_id),
                        NULL,
                        :homeTeamScore,
                        :awayTeamScore,
                        :points
                    )
                    ON CONFLICT (user_id, match_id) WHERE match_id IS NOT NULL DO UPDATE SET
                    home_score = excluded.home_score,
                    away_score = excluded.away_score;
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            params.addValue("homeTeam", homeTeam);
            params.addValue("awayTeam", awayTeam);
            params.addValue("homeTeamScore", homeTeamScore);
            params.addValue("awayTeamScore", awayTeamScore);
            params.addValue("points", null);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error saving prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void saveCup(String telegramId, int cupMatchId, int homeTeamScore, int awayTeamScore) {
        try {
            String sql = """
                    INSERT INTO predict (user_id, match_id, cup_match_id, home_score, away_score, points)
                    VALUES (
                        (SELECT id FROM users WHERE telegram_id = :telegramId),
                        NULL,
                        :cupMatchId,
                        :homeTeamScore,
                        :awayTeamScore,
                        NULL
                    )
                    ON CONFLICT (user_id, cup_match_id) WHERE cup_match_id IS NOT NULL DO UPDATE SET
                    home_score = excluded.home_score,
                    away_score = excluded.away_score
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource()
                    .addValue("telegramId", telegramId)
                    .addValue("cupMatchId", cupMatchId)
                    .addValue("homeTeamScore", homeTeamScore)
                    .addValue("awayTeamScore", awayTeamScore);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error saving cup prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void deleteCupByUserTelegramId(String telegramId, int cupMatchId) {
        try {
            String sql = """
                    DELETE FROM predict
                    WHERE user_id IN (SELECT id FROM users WHERE telegram_id = :telegramId)
                      AND cup_match_id = :cupMatchId
                    """;
            namedParameterJdbcTemplate.update(sql, new MapSqlParameterSource()
                    .addValue("telegramId", telegramId)
                    .addValue("cupMatchId", cupMatchId));
        } catch (Exception e) {
            panicSender.sendPanic("Error deleting cup prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public List<Prediction> findAllByCupMatchId(int cupMatchId) {
        String sql = "SELECT * FROM predict WHERE cup_match_id = :id";
        List<Prediction> rows = DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                sql, new MapSqlParameterSource("id", cupMatchId), new PredictionMapper()));
        return rows == null ? List.of() : rows;
    }

    public List<Prediction> findAllByCupMatchIdsAndTelegramId(List<Integer> ids, String telegramId) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        try {
            String sql = """
                    SELECT p.* FROM predict p
                    JOIN users u ON p.user_id = u.id
                    WHERE u.telegram_id = :telegramId AND p.cup_match_id IN (:ids)
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql,
                    new MapSqlParameterSource().addValue("telegramId", telegramId).addValue("ids", ids),
                    new PredictionMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public List<Prediction> findAllCupByUserId(int userId) {
        try {
            String sql = """
                    SELECT p.* FROM predict p
                    WHERE p.user_id = :userId AND p.cup_match_id IS NOT NULL
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("userId", userId), new PredictionMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public java.util.Map<Integer, int[]> findOthersPointsByCupMatchIds(java.util.Collection<Integer> cupMatchIds, int excludeUserId) {
        java.util.Map<Integer, int[]> result = new java.util.HashMap<>();
        if (cupMatchIds == null || cupMatchIds.isEmpty()) {
            return result;
        }
        String sql = """
                SELECT cup_match_id, COUNT(*) AS n, SUM(points) AS s
                FROM predict
                WHERE cup_match_id IN (:ids)
                  AND user_id <> :userId
                  AND points IS NOT NULL
                  AND home_score IS NOT NULL
                  AND away_score IS NOT NULL
                GROUP BY cup_match_id
                """;
        MapSqlParameterSource params = new MapSqlParameterSource();
        params.addValue("ids", cupMatchIds);
        params.addValue("userId", excludeUserId);
        namedParameterJdbcTemplate.query(sql, params, rs -> {
            result.put(rs.getInt("cup_match_id"), new int[]{rs.getInt("s"), rs.getInt("n")});
        });
        return result;
    }

    public void updateCupPointsBatch(List<CupPointsUpdate> updates) {
        if (updates == null || updates.isEmpty()) {
            return;
        }
        try {
            String sql = """
                    UPDATE predict SET points = :points
                    WHERE cup_match_id = :cupMatchId AND user_id = :userId
                    """;
            MapSqlParameterSource[] batch = updates.stream()
                    .map(u -> new MapSqlParameterSource()
                            .addValue("cupMatchId", u.cupMatchId())
                            .addValue("userId", u.userId())
                            .addValue("points", u.points()))
                    .toArray(MapSqlParameterSource[]::new);
            namedParameterJdbcTemplate.batchUpdate(sql, batch);
        } catch (Exception e) {
            panicSender.sendPanic("Error batch updating cup prediction points", e);
            serverLogger.error(e.getMessage());
        }
    }

    public record CupPointsUpdate(int cupMatchId, int userId, int points) {
    }

    public void delete(int userId, int matchId) {
        try {
            String sql = """
                    DELETE FROM predict WHERE user_id = :userId AND match_id = :matchId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("userId", userId);
            params.addValue("matchId", matchId);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error deleting prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void deleteCup(int userId, int cupMatchId) {
        try {
            String sql = """
                    DELETE FROM predict WHERE user_id = :userId AND cup_match_id = :cupMatchId
                    """;
            namedParameterJdbcTemplate.update(sql, new MapSqlParameterSource()
                    .addValue("userId", userId)
                    .addValue("cupMatchId", cupMatchId));
        } catch (Exception e) {
            panicSender.sendPanic("Error deleting cup prediction", e);
            serverLogger.error(e.getMessage());
        }
    }

    public Prediction findByCupMatchIdAndUserId(int cupMatchId, int userId) {
        try {
            String sql = """
                    SELECT * FROM predict WHERE user_id = :userId AND cup_match_id = :cupMatchId
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(
                    sql,
                    new MapSqlParameterSource()
                            .addValue("userId", userId)
                            .addValue("cupMatchId", cupMatchId),
                    new PredictionMapper()));
        } catch (Exception e) {
            return null;
        }
    }

    public void deleteByUserTelegramIdAndTeams(String telegramId, String homeTeam, String awayTeam) {
        try {
            String sql = """
                    DELETE FROM predict
                    WHERE user_id IN (
                        SELECT id
                        FROM users
                        WHERE telegram_id = :telegramId
                    )
                    AND match_id IN (
                        SELECT id
                        FROM match
                        WHERE home_team_id IN (
                            SELECT id
                            FROM teams
                            WHERE code = :homeTeam
                        )
                          AND away_team_id IN (
                            SELECT id
                            FROM teams
                            WHERE code = :awayTeam
                        )
                    )
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            params.addValue("homeTeam", homeTeam);
            params.addValue("awayTeam", awayTeam);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error deleting prediction by user telegram id and teams", e);
            serverLogger.error(e.getMessage());
        }
    }

    public Prediction findByMatchIdAndUserId(int matchId, int userId) {
        try {
            String sql = """
                    SELECT * FROM predict WHERE user_id = :userId AND match_id = :matchId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("userId", userId);
            params.addValue("matchId", matchId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(sql, params, new PredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding prediction by match id and user id", e);
            serverLogger.error(e.getMessage());
            return null;
        }
    }

    public List<Prediction> findAllByMatchIds(List<Integer> matchIds) {
        if (matchIds == null || matchIds.isEmpty()) {
            return List.of();
        }
        try {
            String sql = """
                    SELECT * FROM predict
                    JOIN match m ON match_id = m.id
                    WHERE match_id IN (:matchIds)
                    ORDER BY m.starts_at, m.id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("matchIds", matchIds);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new PredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding prediction by match ids", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Prediction> findAllByMatchIdsAndTelegramId(List<Integer> matchIds, String telegramId) {
        if (matchIds == null || matchIds.isEmpty()) {
            return List.of();
        }
        try {
            String sql = """
                    SELECT p.*
                    FROM predict p
                    JOIN users u ON p.user_id = u.id
                    WHERE u.telegram_id = :telegramId
                      AND p.match_id IN (:matchIds)
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            params.addValue("matchIds", matchIds);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new PredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding predictions by match ids and telegram id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public java.util.Map<Integer, int[]> findOthersPointsByMatchIds(java.util.Collection<Integer> matchIds, int excludeUserId) {
        java.util.Map<Integer, int[]> result = new java.util.HashMap<>();
        if (matchIds == null || matchIds.isEmpty()) {
            return result;
        }
        String sql = """
                SELECT match_id, COUNT(*) AS n, SUM(points) AS s
                FROM predict
                WHERE match_id IN (:ids)
                  AND user_id <> :userId
                  AND points IS NOT NULL
                  AND home_score IS NOT NULL
                  AND away_score IS NOT NULL
                GROUP BY match_id
                """;
        MapSqlParameterSource params = new MapSqlParameterSource();
        params.addValue("ids", matchIds);
        params.addValue("userId", excludeUserId);
        namedParameterJdbcTemplate.query(sql, params, rs -> {
            result.put(rs.getInt("match_id"), new int[]{rs.getInt("s"), rs.getInt("n")});
        });
        return result;
    }

    public List<MatchPrediction> findAllByUserId(int userId) {
        try {
            String sql = """
                    SELECT m.home_team_id, m.away_team_id, m.home_score, m.away_score, m.id, m.result,
                       m.status, m.week_id, m.starts_at,
                       p.user_id, p.home_score as predict_hts, p.away_score as predict_ats, p.points
                    FROM match m
                    JOIN predict p ON m.id = p.match_id
                    WHERE user_id = :userId
                    ORDER BY m.starts_at DESC
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("userId", userId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new MatchPredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding prediction by user id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public void updatePoints(int matchId, int userId, int points) {
        try {
            String sql = """
                    UPDATE predict SET
                    points = :points WHERE match_id = :matchId AND user_id = :userId
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("points", points);
            params.addValue("matchId", matchId);
            params.addValue("userId", userId);
            namedParameterJdbcTemplate.update(sql, params);
        } catch (Exception e) {
            panicSender.sendPanic("Error updating prediction points", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void updatePointsBatch(List<PointsUpdate> updates) {
        if (updates == null || updates.isEmpty()) {
            return;
        }
        try {
            String sql = """
                    UPDATE predict SET
                    points = :points WHERE match_id = :matchId AND user_id = :userId
                    """;
            MapSqlParameterSource[] batch = updates.stream()
                    .map(u -> new MapSqlParameterSource()
                            .addValue("points", u.points())
                            .addValue("matchId", u.matchId())
                            .addValue("userId", u.userId()))
                    .toArray(MapSqlParameterSource[]::new);
            namedParameterJdbcTemplate.batchUpdate(sql, batch);
        } catch (Exception e) {
            panicSender.sendPanic("Error batch updating prediction points", e);
            serverLogger.error(e.getMessage());
        }
    }

    public record PointsUpdate(int matchId, int userId, int points) {
    }

    public List<Prediction> getAllByMatches(List<Match> matches) {
        try {
            String sql = """
                    SELECT * FROM predict
                    WHERE match_id IN (:matchIds)
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("matchIds", matches.stream().map(Match::getId).toList());
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new PredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding prediction by matches", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<MatchPrediction> findAllByWeekId(int weekId) {
        try {
            String sql = """
                    SELECT m.home_team_id, m.away_team_id, m.home_score, m.away_score, m.id, m.result,
                       m.status, m.week_id, m.starts_at,
                       p.user_id, p.home_score as predict_hts, p.away_score as predict_ats, p.points
                    FROM match m
                    JOIN predict p ON m.id = p.match_id
                    WHERE m.week_id = :weekId
                    ORDER BY m.starts_at, m.id, p.user_id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("weekId", weekId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new MatchPredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all by week id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<MatchPrediction> findAllByWeekIdAndUserTelegramId(int weekId, String telegramId) {
        try {
            String sql = """
                    SELECT m.home_team_id, m.away_team_id, m.home_score, m.away_score, m.id, m.result,
                       m.status, m.week_id, m.starts_at,
                       p.user_id, p.home_score as predict_hts, p.away_score as predict_ats, p.points
                    FROM match m
                    JOIN predict p ON m.id = p.match_id
                    JOIN users u ON p.user_id = u.id
                    WHERE m.week_id = :weekId AND u.telegram_id = :telegramId
                    ORDER BY m.starts_at, m.id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("weekId", weekId);
            params.addValue("telegramId", telegramId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new MatchPredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all by week id", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<MatchPrediction> findAllByWeekIdAndUserId(int weekId, int userId) {
        try {
            String sql = """
                    SELECT m.home_team_id, m.away_team_id, m.home_score, m.away_score, m.id, m.result,
                       m.status, m.week_id, m.starts_at,
                       p.user_id, p.home_score as predict_hts, p.away_score as predict_ats, p.points
                    FROM match m
                    JOIN predict p ON m.id = p.match_id
                    WHERE m.week_id = :weekId AND p.user_id = :userId
                    ORDER BY m.starts_at, m.id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("weekId", weekId);
            params.addValue("userId", userId);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(sql, params, new MatchPredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error finding all by week id and user", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public List<Points> getAllPointsByUsers() {
        try {
            String sql = """
                    SELECT u.login as login, sum(points) as value
                    FROM predict
                    JOIN users u ON user_id = u.id
                    GROUP BY login
                    ORDER BY value;
                    """;

            return DaoUtil.getNullableResult(() -> jdbcTemplate.query(sql, new PointsMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error get all points by users", e);
            serverLogger.error(e.getMessage());
            return List.of();
        }
    }

    public boolean isExist(int userId, int matchId) {
        try {
            String sql = """
                    SELECT EXISTS(SELECT 1 FROM predict WHERE match_id = :matchId AND user_id = :userId)
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("matchId", matchId);
            params.addValue("userId", userId);
            return Boolean.TRUE.equals(namedParameterJdbcTemplate.queryForObject(sql, params, Boolean.class));
        } catch (Exception e) {
            panicSender.sendPanic("Error prediction is exist", e);
            serverLogger.error(e.getMessage());
            return false;
        }
    }

    public boolean isExist(String userTelegramId, int matchId) {
        try {
            String sql = """
                    SELECT EXISTS(
                        SELECT 1 FROM predict
                        JOIN users u ON user_id = u.id
                        WHERE match_id = :matchId AND u.telegram_id = :userTelegramId
                    )
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("matchId", matchId);
            params.addValue("userTelegramId", userTelegramId);
            return Boolean.TRUE.equals(namedParameterJdbcTemplate.queryForObject(sql, params, Boolean.class));
        } catch (Exception e) {
            panicSender.sendPanic("Error prediction is exist", e);
            serverLogger.error(e.getMessage());
            return false;
        }
    }

    public Prediction getByUserTelegramIdAndTeams(String telegramId, String homeTeam, String awayTeam) {
        try {
            String sql = """
                    SELECT *
                    FROM predict
                    WHERE user_id IN (SELECT id
                                      FROM users
                                      WHERE telegram_id = :telegramId)
                      AND match_id IN (SELECT id
                                       FROM match
                                       WHERE home_team_id IN (SELECT id
                                                              FROM teams
                                                              WHERE code = :homeTeam)
                                         AND away_team_id IN (SELECT id
                                                              FROM teams
                                                              WHERE code = :awayTeam))
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            params.addValue("homeTeam", homeTeam);
            params.addValue("awayTeam", awayTeam);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(sql, params, new PredictionMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error prediction is exist", e);
            serverLogger.error(e.getMessage());
            return null;
        }
    }

    public List<Integer> findPredictableWeeksByUserTelegramId(String telegramId) {
        try {
            String sql = """
                    SELECT DISTINCT w.id
                    FROM weeks w
                    JOIN (
                        SELECT DISTINCT m.week_id
                        FROM predict p
                        JOIN match m ON p.match_id = m.id
                        WHERE p.user_id IN (SELECT id FROM users WHERE telegram_id = :telegramId)
                    ) AS subquery ON w.id = subquery.week_id;
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource();
            params.addValue("telegramId", telegramId);
            return namedParameterJdbcTemplate.queryForList(sql, params, Integer.class);
        } catch (Exception e) {
            panicSender.sendPanic("Error on find predictable weeks by user telegram id", e);
            serverLogger.error(e.getMessage());
            return Collections.emptyList();
        }
    }

    public Map<String, Map<Integer, Integer>> getAllUsersCumulativePoints() {
        Map<String, Map<Integer, Integer>> allUsersPoints = new LinkedHashMap<>();
        String sql = """
                    SELECT login, week_id, SUM(total_points) OVER (PARTITION BY user_id ORDER BY week_id) AS cumulative_points
                    FROM (
                        SELECT p.user_id, m.week_id, SUM(p.points) AS total_points
                        FROM match m
                        JOIN predict p ON m.id = p.match_id
                        WHERE status = 'ft'
                        GROUP BY p.user_id, m.week_id
                    ) subquery
                    JOIN users u ON u.id = user_id
                    ORDER BY login, week_id;
                """;
        try (Connection conn = dataSource.getConnection();
             PreparedStatement stmt = conn.prepareStatement(sql);
             ResultSet rs = stmt.executeQuery()) {

            while (rs.next()) {
                String login = rs.getString("login");
                int weekId = rs.getInt("week_id");
                int cumulativePoints = rs.getInt("cumulative_points");

                allUsersPoints.putIfAbsent(login, new LinkedHashMap<>());
                allUsersPoints.get(login).put(weekId, cumulativePoints);
            }
            return allUsersPoints;
        } catch (SQLException e) {
            panicSender.sendPanic("Error on getAllUsersCumulativePoints", e);
            serverLogger.error(e.getMessage());
            return Collections.emptyMap();
        }
    }

    private static class MatchPredictionMapper implements RowMapper<MatchPrediction> {
        @Override
        public MatchPrediction mapRow(ResultSet rs, int rowNum) throws SQLException {

            Match match = Match.builder()
                    .homeTeamId(rs.getInt("home_team_id"))
                    .awayTeamId(rs.getInt("away_team_id"))
                    .homeScore(rs.getInt("home_score"))
                    .awayScore(rs.getInt("away_score"))
                    .id(rs.getInt("id"))
                    .result(rs.getString("result"))
                    .status(rs.getString("status"))
                    .weekId(rs.getInt("week_id"))
                    .startsAt(rs.getTimestamp("starts_at").toLocalDateTime())
                    .build();

            Prediction prediction = Prediction.builder()
                    .userId(rs.getInt("user_id"))
                    .homeScore(rs.getObject("predict_hts", Integer.class))
                    .awayScore(rs.getObject("predict_ats", Integer.class))
                    .points(rs.getObject("points", Integer.class))
                    .build();
            return new MatchPrediction(match, prediction);
        }
    }

    private static final class PredictionMapper implements RowMapper<Prediction> {
        @Override
        public Prediction mapRow(ResultSet rs, int rowNum) throws SQLException {
            Integer matchId = (Integer) rs.getObject("match_id");
            Integer cupId = null;
            try {
                cupId = (Integer) rs.getObject("cup_match_id");
            } catch (SQLException ignored) {
                // column may be absent on very old result sets
            }
            return Prediction.builder()
                    .userId(rs.getInt("user_id"))
                    .matchId(matchId != null ? matchId : 0)
                    .cupMatchId(cupId)
                    .homeScore(rs.getObject("home_score", Integer.class))
                    .awayScore(rs.getObject("away_score", Integer.class))
                    .points(rs.getObject("points", Integer.class))
                    .build();
        }
    }

    private static final class PointsMapper implements RowMapper<Points> {
        @Override
        public Points mapRow(ResultSet rs, int rowNum) throws SQLException {
            return Points.builder()
                    .login(rs.getString("login"))
                    .value(rs.getInt("value"))
                    .build();
        }
    }

    public record MatchPrediction(Match match, Prediction prediction) {
    }
}
