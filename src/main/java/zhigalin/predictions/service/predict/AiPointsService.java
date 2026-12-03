package zhigalin.predictions.service.predict;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import zhigalin.predictions.miniapp.MatchStatus;
import zhigalin.predictions.model.event.CupMatch;
import zhigalin.predictions.model.event.Match;
import zhigalin.predictions.model.predict.TipEvent;
import zhigalin.predictions.recommender.BettingRecommendationService;
import zhigalin.predictions.recommender.RecommenderStatsDao;
import zhigalin.predictions.repository.event.CupMatchDao;
import zhigalin.predictions.repository.event.CupMatchTipDao;
import zhigalin.predictions.service.event.MatchService;

@Service
public class AiPointsService {

    private static final Comparator<TipEvent> EVENT_ORDER = Comparator
            .comparing(TipEvent::at, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparingLong(TipEvent::sequence);

    private final RecommenderStatsDao recommenderStatsDao;
    private final CupMatchTipDao cupMatchTipDao;
    private final BettingRecommendationService bettingRecommendationService;
    private final MatchService matchService;
    private final CupMatchDao cupMatchDao;

    public AiPointsService(
            RecommenderStatsDao recommenderStatsDao,
            CupMatchTipDao cupMatchTipDao,
            BettingRecommendationService bettingRecommendationService,
            MatchService matchService,
            CupMatchDao cupMatchDao
    ) {
        this.recommenderStatsDao = recommenderStatsDao;
        this.cupMatchTipDao = cupMatchTipDao;
        this.bettingRecommendationService = bettingRecommendationService;
        this.matchService = matchService;
        this.cupMatchDao = cupMatchDao;
    }

    public Integer seasonFlooredPoints() {
        List<TipEvent> events = new ArrayList<>();
        events.addAll(recommenderStatsDao.findFrozenTipEventsForCurrentSeason());
        events.addAll(cupMatchTipDao.findFinishedTipEvents());
        if (events.isEmpty()) {
            return null;
        }
        events.sort(EVENT_ORDER);
        return flooredTotal(events);
    }

    static int flooredTotal(List<TipEvent> events) {
        int running = 0;
        for (TipEvent e : events) {
            int points = PredictionService.computePoints(
                    e.cup() ? ScoringMode.CUP : ScoringMode.EPL,
                    e.actualHome(), e.actualAway(), e.tipHome(), e.tipAway());
            running = Math.max(0, running + points);
        }
        return running;
    }

    public Integer weeklyFinishedPoints(int weekId) {
        List<Match> finished = matchService.findAllByWeekId(weekId).stream()
                .filter(m -> "ft".equalsIgnoreCase(m.getStatus()))
                .filter(m -> m.getHomeScore() != null && m.getAwayScore() != null)
                .toList();
        return sumTips(finished, bettingRecommendationService.kickoffScoresByMatchIds(
                finished.stream().map(Match::getId).toList()), ScoringMode.EPL);
    }

    public Integer liveWeekPoints(int weekId) {
        List<Match> live = matchService.findAllByWeekId(weekId).stream()
                .filter(MatchStatus::isLiveLike)
                .filter(m -> m.getHomeScore() != null && m.getAwayScore() != null)
                .toList();
        return sumTips(live, bettingRecommendationService.kickoffScoresByMatchIds(
                live.stream().map(Match::getId).toList()), ScoringMode.EPL);
    }

    public Integer liveCupPoints() {
        List<CupMatch> live = cupMatchDao.findOnline().stream()
                .filter(m -> m.getHomeScore() != null && m.getAwayScore() != null)
                .toList();
        if (live.isEmpty()) {
            return null;
        }
        Map<Integer, int[]> tips = cupMatchTipDao.kickoffScoresByCupMatchIds(
                live.stream().map(CupMatch::getId).toList());
        int sum = 0;
        int scored = 0;
        for (CupMatch m : live) {
            int[] tip = tips.get(m.getId());
            if (tip != null) {
                sum += PredictionService.computePoints(
                        ScoringMode.CUP, m.getHomeScore(), m.getAwayScore(), tip[0], tip[1]);
                scored++;
            }
        }
        return scored == 0 ? null : sum;
    }

    private static Integer sumTips(List<Match> matches, Map<Integer, int[]> tips, ScoringMode mode) {
        if (matches.isEmpty()) {
            return null;
        }
        int sum = 0;
        int scored = 0;
        for (Match m : matches) {
            int[] tip = tips.get(m.getId());
            if (tip != null) {
                sum += PredictionService.computePoints(mode, m.getHomeScore(), m.getAwayScore(), tip[0], tip[1]);
                scored++;
            }
        }
        return scored == 0 ? null : sum;
    }
}
