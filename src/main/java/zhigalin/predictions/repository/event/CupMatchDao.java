package zhigalin.predictions.repository.event;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.DependsOn;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import zhigalin.predictions.model.event.CupMatch;
import zhigalin.predictions.panic.PanicSender;
import zhigalin.predictions.util.DaoUtil;

@Repository
@DependsOn("cupMatchesSchemaMigration")
public class CupMatchDao {

    private final NamedParameterJdbcTemplate namedParameterJdbcTemplate;
    private final Logger serverLogger = LoggerFactory.getLogger("server");
    private final PanicSender panicSender;

    public CupMatchDao(DataSource dataSource, PanicSender panicSender) {
        this.namedParameterJdbcTemplate = new NamedParameterJdbcTemplate(dataSource);
        this.panicSender = panicSender;
    }

    public void upsert(CupMatch match) {
        String sql = """
                INSERT INTO cup_match (
                    id, competition, espn_id,
                    home_team_id, away_team_id,
                    home_name, away_name, home_logo_url, away_logo_url,
                    home_espn_code, away_espn_code,
                    home_score, away_score, result, status,
                    starts_at, finished_at, live_score_message_id,
                    aet_home, aet_away, pen_home, pen_away
                ) VALUES (
                    :publicId, :competition, :espnId,
                    :homeTeamId, :awayTeamId,
                    :homeName, :awayName, :homeLogoUrl, :awayLogoUrl,
                    :homeEspnCode, :awayEspnCode,
                    :homeScore, :awayScore, :result, :status,
                    :localDateTime, :finishedAt, :liveScoreMessageId,
                    :aetHome, :aetAway, :penHome, :penAway
                )
                ON CONFLICT (competition, espn_id) DO UPDATE SET
                    id = EXCLUDED.id,
                    home_team_id = EXCLUDED.home_team_id,
                    away_team_id = EXCLUDED.away_team_id,
                    home_name = EXCLUDED.home_name,
                    away_name = EXCLUDED.away_name,
                    home_logo_url = EXCLUDED.home_logo_url,
                    away_logo_url = EXCLUDED.away_logo_url,
                    home_espn_code = EXCLUDED.home_espn_code,
                    away_espn_code = EXCLUDED.away_espn_code,
                    home_score = EXCLUDED.home_score,
                    away_score = EXCLUDED.away_score,
                    result = EXCLUDED.result,
                    status = EXCLUDED.status,
                    starts_at = EXCLUDED.starts_at,
                    finished_at = COALESCE(EXCLUDED.finished_at, cup_match.finished_at),
                    live_score_message_id = COALESCE(EXCLUDED.live_score_message_id, cup_match.live_score_message_id),
                    aet_home = EXCLUDED.aet_home,
                    aet_away = EXCLUDED.aet_away,
                    pen_home = EXCLUDED.pen_home,
                    pen_away = EXCLUDED.pen_away
                """;
        try {
            namedParameterJdbcTemplate.update(sql, params(match));
        } catch (Exception e) {
            panicSender.sendPanic("Error upsert cup_match", e);
            serverLogger.error(e.getMessage());
        }
    }

    public void update(CupMatch match) {
        String sql = """
                UPDATE cup_match SET
                    home_score = :homeScore,
                    away_score = :awayScore,
                    result = :result,
                    status = :status,
                    starts_at = :localDateTime,
                    finished_at = :finishedAt,
                    live_score_message_id = :liveScoreMessageId,
                    home_team_id = :homeTeamId,
                    away_team_id = :awayTeamId,
                    home_name = :homeName,
                    away_name = :awayName,
                    home_logo_url = :homeLogoUrl,
                    away_logo_url = :awayLogoUrl,
                    home_espn_code = :homeEspnCode,
                    away_espn_code = :awayEspnCode
                WHERE id = :publicId
                """;
        try {
            namedParameterJdbcTemplate.update(sql, params(match));
        } catch (Exception e) {
            panicSender.sendPanic("Error update cup_match", e);
            serverLogger.error(e.getMessage());
        }
    }

    public CupMatch findById(int publicId) {
        try {
            String sql = "SELECT * FROM cup_match WHERE id = :publicId";
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.queryForObject(
                    sql, new MapSqlParameterSource("publicId", publicId), new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by id", e);
            return null;
        }
    }

    public List<CupMatch> findAllByPublicIds(java.util.Collection<Integer> publicIds) {
        if (publicIds == null || publicIds.isEmpty()) {
            return List.of();
        }
        try {
            String sql = "SELECT * FROM cup_match WHERE id IN (:ids)";
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("ids", publicIds), new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by ids", e);
            return List.of();
        }
    }

    public List<CupMatch> findAllByTeamPublicId(int teamPublicId) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE home_team_id = :teamPublicId OR away_team_id = :teamPublicId
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("teamPublicId", teamPublicId), new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by team", e);
            return List.of();
        }
    }

    public List<CupMatch> findAllByDateOrOnline(LocalDate date) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE (CAST(starts_at AS DATE) = :date
                           OR (status IS NOT NULL
                               AND LOWER(status) NOT IN ('ns', 'pst', 'tbd', 'ft', 'aet', 'pen',
                                                         'canc', 'abd', 'awrd', 'wo')))
                      AND (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("date", date), new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by date or online", e);
            return List.of();
        }
    }

    public List<CupMatch> findAllByDate(LocalDate date) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE CAST(starts_at AS DATE) = :date
                      AND (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("date", date), new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by date", e);
            return List.of();
        }
    }

    public List<CupMatch> findOnline() {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE status IS NOT NULL
                      AND status NOT IN ('ns', 'ft', 'pst', 'aet', 'pen')
                      AND (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new CupMatchMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public List<CupMatch> findByCompetition(String competition) {
        return findByCompetitionBrowse(
                competition,
                LocalDate.now(zhigalin.predictions.util.AppTimeZones.DISPLAY),
                zhigalin.predictions.service.DataInitService.seasonStartDate()
        );
    }

    /**
     * Finished matches from {@code seasonStart} plus upcoming from {@code fromDate}.
     * Requires at least one linked EPL club ({@code home_team_id} / {@code away_team_id}).
     */
    public List<CupMatch> findByCompetitionBrowse(
            String competition,
            LocalDate fromDate,
            LocalDate seasonStart
    ) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE competition = :competition
                      AND (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                      AND CAST(starts_at AS DATE) >= :seasonStart
                      AND (
                            status IN ('ft', 'aet', 'pen')
                            OR CAST(starts_at AS DATE) >= :fromDate
                      )
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource()
                    .addValue("competition", competition)
                    .addValue("fromDate", fromDate)
                    .addValue("seasonStart", seasonStart);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, params, new CupMatchMapper()));
        } catch (Exception e) {
            panicSender.sendPanic("Error find cup_match by competition", e);
            return List.of();
        }
    }

    public List<CupMatch> findAllOrdered() {
        return findAllBrowse(
                LocalDate.now(zhigalin.predictions.util.AppTimeZones.DISPLAY),
                zhigalin.predictions.service.DataInitService.seasonStartDate()
        );
    }

    public List<CupMatch> findAllBrowse(LocalDate fromDate, LocalDate seasonStart) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                      AND CAST(starts_at AS DATE) >= :seasonStart
                      AND (
                            status IN ('ft', 'aet', 'pen')
                            OR CAST(starts_at AS DATE) >= :fromDate
                      )
                    ORDER BY starts_at, id
                    """;
            MapSqlParameterSource params = new MapSqlParameterSource()
                    .addValue("fromDate", fromDate)
                    .addValue("seasonStart", seasonStart);
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, params, new CupMatchMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public List<CupMatch> findAllFrom(LocalDate fromDate) {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE CAST(starts_at AS DATE) >= :fromDate
                    ORDER BY starts_at, id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql, new MapSqlParameterSource("fromDate", fromDate), new CupMatchMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public int deleteBeforeDate(LocalDateTime before) {
        try {
            return namedParameterJdbcTemplate.update(
                    "DELETE FROM cup_match WHERE starts_at IS NOT NULL AND starts_at < :before",
                    new MapSqlParameterSource("before", before)
            );
        } catch (Exception e) {
            serverLogger.error("deleteBeforeDate cup_match: {}", e.getMessage());
            return 0;
        }
    }

    /**
     * Rows with no linked EPL club, or both sides linked but names look non-EPL after bad MUN mapping.
     * Also drops rows where neither team_id is set.
     */
    public int deleteWithoutEplTeam() {
        try {
            return namedParameterJdbcTemplate.update(
                    """
                            DELETE FROM cup_match
                            WHERE home_team_id IS NULL AND away_team_id IS NULL
                            """,
                    new MapSqlParameterSource()
            );
        } catch (Exception e) {
            serverLogger.error("deleteWithoutEplTeam cup_match: {}", e.getMessage());
            return 0;
        }
    }

    public int deleteByPublicId(int publicId) {
        try {
            return namedParameterJdbcTemplate.update(
                    "DELETE FROM cup_match WHERE id = :id",
                    new MapSqlParameterSource("id", publicId)
            );
        } catch (Exception e) {
            serverLogger.error("deleteByPublicId cup_match: {}", e.getMessage());
            return 0;
        }
    }

    /** All rows (no season/EPL filter) — for purge/repair. */
    public List<CupMatch> findAllRaw() {
        try {
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    "SELECT * FROM cup_match ORDER BY id",
                    new CupMatchMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public List<CupMatch> findFinished() {
        try {
            String sql = """
                    SELECT * FROM cup_match
                    WHERE status = 'ft'
                      AND (home_team_id IS NOT NULL OR away_team_id IS NOT NULL)
                      AND CAST(starts_at AS DATE) >= :seasonStart
                    ORDER BY COALESCE(finished_at, starts_at), id
                    """;
            return DaoUtil.getNullableResult(() -> namedParameterJdbcTemplate.query(
                    sql,
                    new MapSqlParameterSource(
                            "seasonStart",
                            zhigalin.predictions.service.DataInitService.seasonStartDate()),
                    new CupMatchMapper()));
        } catch (Exception e) {
            return List.of();
        }
    }

    public void updateLiveScoreMessageId(int publicId, Integer messageId) {
        try {
            namedParameterJdbcTemplate.update(
                    "UPDATE cup_match SET live_score_message_id = :mid WHERE id = :id",
                    new MapSqlParameterSource().addValue("mid", messageId).addValue("id", publicId));
        } catch (Exception e) {
            serverLogger.error("updateLiveScoreMessageId cup: {}", e.getMessage());
        }
    }

    private static MapSqlParameterSource params(CupMatch match) {
        return new MapSqlParameterSource()
                .addValue("publicId", match.getId())
                .addValue("competition", match.getCompetition())
                .addValue("espnId", match.getEspnId())
                .addValue("homeTeamId", match.getHomeTeamId())
                .addValue("awayTeamId", match.getAwayTeamId())
                .addValue("homeName", match.getHomeName())
                .addValue("awayName", match.getAwayName())
                .addValue("homeLogoUrl", match.getHomeLogoUrl())
                .addValue("awayLogoUrl", match.getAwayLogoUrl())
                .addValue("homeEspnCode", match.getHomeEspnCode())
                .addValue("awayEspnCode", match.getAwayEspnCode())
                .addValue("homeScore", match.getHomeScore())
                .addValue("awayScore", match.getAwayScore())
                .addValue("result", match.getResult())
                .addValue("status", match.getStatus())
                .addValue("localDateTime", match.getStartsAt())
                .addValue("finishedAt", match.getFinishedAt())
                .addValue("liveScoreMessageId", match.getLiveScoreMessageId())
                .addValue("aetHome", match.getAetHome())
                .addValue("aetAway", match.getAetAway())
                .addValue("penHome", match.getPenHome())
                .addValue("penAway", match.getPenAway());
    }

    private static final class CupMatchMapper implements RowMapper<CupMatch> {
        @Override
        public CupMatch mapRow(ResultSet rs, int rowNum) throws SQLException {
            Timestamp ldt = rs.getTimestamp("starts_at");
            Timestamp fat = rs.getTimestamp("finished_at");
            return CupMatch.builder()
                    .id(rs.getInt("id"))
                    .competition(rs.getString("competition"))
                    .espnId(rs.getString("espn_id"))
                    .homeTeamId((Integer) rs.getObject("home_team_id"))
                    .awayTeamId((Integer) rs.getObject("away_team_id"))
                    .homeName(rs.getString("home_name"))
                    .awayName(rs.getString("away_name"))
                    .homeLogoUrl(rs.getString("home_logo_url"))
                    .awayLogoUrl(rs.getString("away_logo_url"))
                    .homeEspnCode(rs.getString("home_espn_code"))
                    .awayEspnCode(rs.getString("away_espn_code"))
                    .homeScore((Integer) rs.getObject("home_score"))
                    .awayScore((Integer) rs.getObject("away_score"))
                    .result(rs.getString("result"))
                    .status(rs.getString("status"))
                    .startsAt(ldt != null ? ldt.toLocalDateTime() : null)
                    .finishedAt(fat != null ? fat.toLocalDateTime() : null)
                    .liveScoreMessageId((Integer) rs.getObject("live_score_message_id"))
                    .aetHome((Integer) rs.getObject("aet_home"))
                    .aetAway((Integer) rs.getObject("aet_away"))
                    .penHome((Integer) rs.getObject("pen_home"))
                    .penAway((Integer) rs.getObject("pen_away"))
                    .build();
        }
    }
}
