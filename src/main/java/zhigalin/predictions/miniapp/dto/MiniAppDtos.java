package zhigalin.predictions.miniapp.dto;

import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;
import zhigalin.predictions.recommender.RecommendationInsight;
import zhigalin.predictions.recommender.model.TipTrackRecord;

public final class MiniAppDtos {

    private MiniAppDtos() {
    }

    public record ProfileResponse(
            String login,
            int currentWeekId,
            int season,
            String weekLabel,
            String dnsHint,
            boolean bettingRecommenderEnabled,
            boolean admin
    ) {
    }

    public record WeekItem(int id, boolean hasPredictions) {
    }

    public record MatchItem(
            int publicId,
            int weekId,
            String homeCode,
            String homeName,
            String homeLogo,
            String awayCode,
            String awayName,
            String awayLogo,
            String status,
            Integer homeScore,
            Integer awayScore,
            String kickoff,
            boolean canPredict,
            boolean hasPrediction,
            Integer predictHome,
            Integer predictAway,
            Integer points,
            Double oddHome,
            Double oddDraw,
            Double oddAway,
            String predictUntil,
            Long predictSecondsLeft,
            Long kickoffSecondsLeft,
            Integer recommendedHome,
            Integer recommendedAway,
            boolean weekBonus,
            boolean cup,
            String competition,
            Integer cupMatchId,
            String scoreNote
    ) {
        @JsonProperty("bonusMatchId")
        public Integer bonusMatchId() {
            return cupMatchId;
        }
    }

    public record LeaderboardEntry(
            String login, int points, Integer provisionalPoints, Integer liveDelta, boolean ai
    ) {
        public LeaderboardEntry(String login, int points, Integer provisionalPoints, Integer liveDelta) {
            this(login, points, provisionalPoints, liveDelta, false);
        }
    }

    public record LeaderboardResponse(List<LeaderboardEntry> entries, Integer weekId, String title, boolean liveActive) {
    }

    public record StandingItem(
            int place,
            String code,
            String name,
            String logo,
            int played,
            int won,
            int drawn,
            int lost,
            int goalsFor,
            int goalsAgainst,
            int points,
            int placeDelta,
            String liveScore,
            String liveResult
    ) {
    }

    public record TeamMatchItem(
            int publicId,
            int weekId,
            String homeCode,
            String homeName,
            String homeLogo,
            String awayCode,
            String awayName,
            String awayLogo,
            String status,
            Integer homeScore,
            Integer awayScore,
            String kickoff
    ) {
    }

    public record TeamMatchesResponse(
            String teamCode,
            String teamName,
            List<TeamMatchItem> lastMatches,
            List<TeamMatchItem> upcomingMatches
    ) {
    }

    public record TeamProfileResponse(
            String teamCode,
            String teamName,
            String logo,
            Integer place,
            Integer played,
            Integer won,
            Integer drawn,
            Integer lost,
            Integer goalsFor,
            Integer goalsAgainst,
            Integer points,
            List<FormItem> form,
            TeamSeasonStats seasonStats,
            List<TeamPlayerLeaderItem> leaders,
            List<TeamMatchItem> lastMatches,
            List<TeamMatchItem> upcomingMatches
    ) {
    }

    public record TeamSeasonStats(
            Double xg,
            Double xga,
            Double goalsDelta,
            Double scoredPerMatch,
            Double concededPerMatch,
            Double bttsPct,
            Double csPct,
            Double over25Pct,
            Double homePpg,
            Double awayPpg,
            Double winningAtHtPct,
            Double htPpg,
            Double possessionPct,
            Double shotsPerMatch,
            Double shotsOnTargetPerMatch,
            Integer cleanSheets,
            Double scoredFirstPct,
            Double leadPct,
            Double trailPct,
            Double equaliserScoredPct,
            Double equaliserConcededPct,
            Double avgFirstGoalMin
    ) {
        public boolean isEmpty() {
            return xg == null && xga == null && goalsDelta == null
                    && scoredPerMatch == null && concededPerMatch == null
                    && bttsPct == null && csPct == null && over25Pct == null
                    && homePpg == null && awayPpg == null
                    && winningAtHtPct == null && htPpg == null
                    && possessionPct == null && shotsPerMatch == null
                    && shotsOnTargetPerMatch == null && cleanSheets == null
                    && scoredFirstPct == null && leadPct == null && trailPct == null
                    && equaliserScoredPct == null && equaliserConcededPct == null
                    && avgFirstGoalMin == null;
        }
    }

    public record TeamPlayerLeaderItem(
            String name,
            String position,
            int appearances,
            int goals,
            int assists,
            Integer saves
    ) {
    }

    public record H2hItem(
            String leagueName,
            String kickoff,
            String homeCode,
            String awayCode,
            Integer homeScore,
            Integer awayScore
    ) {
    }

    public record FormItem(
            String outcome,
            int ownScore,
            int opponentScore,
            String opponentCode,
            String kickoff,
            boolean home
    ) {
    }

    public record MatchNewsItem(
            String title,
            String url,
            String publishedAt
    ) {
    }

    public record InjuryItem(
            String teamCode,
            String playerName,
            String kind
    ) {
    }

    public record MatchInsightsResponse(
            List<FormItem> homeForm,
            List<FormItem> awayForm,
            List<MatchNewsItem> news,
            MatchRecommendationResponse recommendation,
            List<InjuryItem> injuries,
            List<LineupPlayerItem> homeLineup,
            List<LineupPlayerItem> awayLineup
    ) {
    }

    public record CupTipResponse(
            boolean available,
            int recommendedHome,
            int recommendedAway,
            double expectedPoints,
            double pHome,
            double pDraw,
            double pAway,
            boolean formApplied
    ) {
    }

    public record MatchRecommendationResponse(
            int recommendedHome,
            int recommendedAway,
            @JsonProperty("expectedHomeGoals") double expectedHome,
            @JsonProperty("expectedAwayGoals") double expectedAway,
            double scoreProbability,
            Integer modelHome,
            Integer modelAway,
            Double modelProbability,
            Double modelHomeWin,
            Double modelDraw,
            Double modelAwayWin,
            List<ExplanationStatRow> explanationRows,
            List<String> explanationNotes,
            List<String> explanationLines,
            String summary,
            String analysis,
            ScoreDistributionDto distribution,
            RecommendationInsight.Insight insight,
            Long computedAtMs,
            Long frozenAtMs,
            TipTrackRecord track
    ) {
    }

    public record ScoreDistributionDto(
            List<List<Double>> matrix,
            double homeWin,
            double draw,
            double awayWin,
            double btts,
            double over05,
            double over15,
            double over25,
            double over35,
            List<TopScoreDto> topScores
    ) {
    }

    public record TopScoreDto(int home, int away, double probability) {
    }

    public record ExplanationStatRow(
            String metric,
            String home,
            String away
    ) {
    }

    public record BettingRecommenderRequest(boolean enabled) {
    }

    public record LineupPlayerItem(
            int number,
            String name,
            String position
    ) {
    }

    public record PlayerStatItem(
            String name,
            String label,
            String abbreviation,
            String value
    ) {
    }

    public record FormationPlayerItem(
            String id,
            int number,
            String name,
            String shortName,
            String lastName,
            String position,
            String positionName,
            int formationPlace,
            boolean starter,
            boolean subbedOut,
            boolean subbedIn,
            String subPartnerId,
            String subPartnerName,
            String jerseyImage,
            Integer goals,
            Integer assists,
            Integer yellowCards,
            Integer redCards,
            List<PlayerStatItem> stats
    ) {
    }

    public record TeamFormationItem(
            String side,
            String teamCode,
            String formation,
            String kitColor,
            String kitAlternateColor,
            List<FormationPlayerItem> starters,
            List<FormationPlayerItem> bench
    ) {
    }

    public record MatchEventItem(
            String minute,
            String text,
            String type,
            Integer period,
            Double fieldX,
            Double fieldY,
            Double field2X,
            Double field2Y,
            Double goalPositionY,
            String teamName,
            String shortText,
            String playerName
    ) {
    }

    public record MatchStatItem(
            String key,
            String label,
            String homeValue,
            String awayValue
    ) {
    }

    public record LiveMatchDetailsResponse(
            boolean live,
            List<LineupPlayerItem> homeLineup,
            List<LineupPlayerItem> awayLineup,
            TeamFormationItem homeFormation,
            TeamFormationItem awayFormation,
            List<MatchEventItem> events,
            List<MatchStatItem> matchStats,
            String homeColor,
            String awayColor,
            Integer homeScore,
            Integer awayScore,
            String status,
            String scoreNote
    ) {
    }

    public record ClientLogRequest(
            String level,
            String event,
            String details,
            String href,
            String userAgent
    ) {
    }

    public record PredictRequest(
            String homeCode,
            String awayCode,
            int homeScore,
            int awayScore,
            @JsonAlias("bonusMatchId") Integer cupMatchId
    ) {
    }

    public record ActionResponse(boolean ok, String message, Integer predictHome, Integer predictAway) {
        public ActionResponse(boolean ok, String message) {
            this(ok, message, null, null);
        }
    }

    public record TodayMatchesResponse(List<MatchItem> matches, boolean hasLive) {
    }

    public record ChartSeries(String login, String label, List<Integer> points) {
    }

    public record PointsChartResponse(List<Integer> weeks, List<ChartSeries> series) {
    }

    public record CrowdScoreBucket(String score, int count, int percent) {
    }

    public record CrowdMeterResponse(
            int matchId,
            int totalPredictions,
            int homeWinPct,
            int drawPct,
            int awayWinPct,
            List<CrowdScoreBucket> topScores
    ) {
    }

    public record WeekReviewItem(
            int publicId,
            String homeCode,
            String awayCode,
            String status,
            Integer homeScore,
            Integer awayScore,
            Integer predictHome,
            Integer predictAway,
            Integer points,
            boolean hasPrediction,
            Integer recommendedHome,
            Integer recommendedAway,
            String scoreNote
    ) {
    }

    public record WeekReviewResponse(
            int weekId,
            int totalPoints,
            List<WeekReviewItem> items
    ) {
    }

    public record CupCompetitionItem(
            String competition,
            String label,
            boolean hasPredictions,
            int matchCount
    ) {
    }

    public record CupReviewResponse(
            String competition,
            String label,
            int totalPoints,
            List<WeekReviewItem> items
    ) {
    }

    public record ProfileHighlight(String label, String value, String hint) {
    }

    public record ProfileBreakdownRow(String label, int count, String percent, String description) {
    }

    public record ProfileTeamPredictionItem(
            int matchId,
            String homeCode,
            String awayCode,
            String kickoff,
            boolean finished,
            boolean weekBonus,
            boolean cup,
            String competition,
            Integer homeScore,
            Integer awayScore,
            Integer predictHome,
            Integer predictAway,
            Integer points,
            Integer aiHome,
            Integer aiAway,
            Integer aiPoints,
            Double othersAvgPoints,
            int othersCount
    ) {
    }

    public record ProfileTeamPredictionsResponse(
            String teamCode,
            String teamName,
            String logo,
            int matches,
            Double avgPoints,
            int aiMatches,
            Double aiAvgPoints,
            Double othersAvgPoints,
            List<ProfileTeamPredictionItem> items
    ) {
    }

    public record ProfileTeamQualityRow(
            String teamCode,
            String teamName,
            String logo,
            int matches,
            Double avgPoints,
            String hint
    ) {
    }

    public record ProfileHabitRow(String label, String value, String description) {
    }

    public record ProfileWeekHighlight(int weekId, int points, String description) {
    }

    public record ProfileStatsResponse(
            String login,
            String weekLabel,
            int season,
            int currentWeekId,
            int seasonPoints,
            int currentWeekPoints,
            Integer bonusMatchPublicId,
            String bonusMatchLabel,
            int finishedMatches,
            int predictedFinished,
            List<ProfileHighlight> highlights,
            List<ProfileBreakdownRow> breakdown,
            List<ProfileTeamQualityRow> teams,
            List<ProfileHabitRow> habits,
            ProfileWeekHighlight bestWeek,
            ProfileWeekHighlight worstWeek,
            int bonusMatchCount,
            Double bonusAvgPoints,
            String bonusHint,
            int cupMatchCount,
            Double cupAvgPoints,
            String cupHint
    ) {
    }

    public record AdminTableItem(
            String id,
            String label,
            List<String> primaryKeys,
            boolean readOnly,
            boolean noInsert,
            boolean noDelete
    ) {
    }

    public record AdminColumnItem(String name, String dataType, boolean nullable, String defaultValue) {
    }

    public record AdminTableRowsResponse(
            long total,
            int limit,
            int offset,
            List<Map<String, Object>> rows
    ) {
    }

    public record AdminRowSaveRequest(Map<String, Object> values, Map<String, Object> primaryKey, String mode) {
    }

    public record AdminRowMutationResponse(boolean ok, String message) {
    }

    public record AdminMatchListItem(MatchItem match, boolean espnEditBlocked, String kickoffLocal) {
    }

    public record AdminMatchDetailResponse(
            MatchItem match,
            boolean espnEditBlocked,
            String kickoffLocal,
            List<AdminPredictionItem> predictions,
            int usersTotal,
            int predictionsCount,
            int missingPredictionsOnRecalc
    ) {
    }

    public record AdminCupMatchDetailResponse(
            MatchItem match,
            boolean espnEditBlocked,
            String kickoffLocal,
            List<AdminPredictionItem> predictions,
            int usersTotal,
            int predictionsCount,
            int missingPredictionsOnRecalc,
            @JsonProperty("aetHomeScore") Integer aetHome,
            @JsonProperty("aetAwayScore") Integer aetAway,
            @JsonProperty("penHomeScore") Integer penHome,
            @JsonProperty("penAwayScore") Integer penAway
    ) {
    }

    public record AdminPredictionItem(
            int userId,
            String login,
            String telegramId,
            String role,
            Integer homeScore,
            Integer awayScore,
            Integer points,
            boolean weekBonus
    ) {
    }

    public record AdminMatchPatchRequest(
            Integer homeScore,
            Integer awayScore,
            String status,
            String kickoffLocal
    ) {
    }

    public record AdminPredictionUpsertRequest(
            int userId,
            @JsonProperty("matchPublicId") @JsonAlias("matchId") Integer matchId,
            Integer cupMatchId,
            Integer homeScore,
            Integer awayScore
    ) {
    }

    public record AdminPredictionDeleteRequest(
            int userId,
            @JsonProperty("matchPublicId") @JsonAlias("matchId") Integer matchId,
            Integer cupMatchId
    ) {
    }

    public record AdminPredictionListItem(
            String kind,
            int userId,
            String login,
            String telegramId,
            String role,
            @JsonProperty("matchPublicId") Integer matchId,
            Integer cupMatchId,
            Integer predictHome,
            Integer predictAway,
            Integer points,
            boolean weekBonus,
            String matchStatus,
            String homeCode,
            String awayCode,
            String homeName,
            String awayName,
            String homeLogo,
            String awayLogo,
            Integer weekId
    ) {
    }

    public record AdminUserItem(
            int id,
            String login,
            String telegramId,
            String role,
            boolean bettingRecommenderEnabled,
            int predictionCount
    ) {
    }

    public record AdminUserDetailResponse(AdminUserItem user, List<AdminUserPredictionRow> predictions) {
    }

    public record AdminUserPredictionRow(
            String kind,
            @JsonProperty("matchPublicId") Integer matchId,
            Integer cupMatchId,
            String label,
            String matchStatus,
            Integer predictHome,
            Integer predictAway,
            Integer points,
            String homeCode,
            String awayCode,
            String homeName,
            String awayName,
            String homeLogo,
            String awayLogo
    ) {
    }
}
