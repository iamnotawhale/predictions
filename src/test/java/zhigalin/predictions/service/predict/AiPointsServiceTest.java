package zhigalin.predictions.service.predict;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import zhigalin.predictions.model.event.CupMatch;
import zhigalin.predictions.model.event.Match;
import zhigalin.predictions.model.predict.TipEvent;
import zhigalin.predictions.recommender.BettingRecommendationService;
import zhigalin.predictions.recommender.RecommenderStatsDao;
import zhigalin.predictions.repository.event.CupMatchDao;
import zhigalin.predictions.repository.event.CupMatchTipDao;
import zhigalin.predictions.service.event.MatchService;

class AiPointsServiceTest {

    private final RecommenderStatsDao statsDao = mock(RecommenderStatsDao.class);
    private final CupMatchTipDao cupTipDao = mock(CupMatchTipDao.class);
    private final BettingRecommendationService recommender = mock(BettingRecommendationService.class);
    private final MatchService matchService = mock(MatchService.class);
    private final CupMatchDao cupMatchDao = mock(CupMatchDao.class);
    private final AiPointsService service = new AiPointsService(
            statsDao, cupTipDao, recommender, matchService, cupMatchDao);

    private static TipEvent event(int tipHome, int tipAway, int realHome, int realAway, int minute, boolean cup) {
        return new TipEvent(LocalDateTime.of(2026, 1, 1, 12, minute), minute,
                tipHome, tipAway, realHome, realAway, cup);
    }

    private static Match match(int id, String status, Integer home, Integer away) {
        return Match.builder().id(id).status(status).homeScore(home).awayScore(away).build();
    }

    private static CupMatch cup(int id, String status, Integer home, Integer away) {
        return CupMatch.builder().id(id).status(status).homeScore(home).awayScore(away).build();
    }

    @Test
    void flooredTotalAppliesFloorAfterEachEvent() {
        List<TipEvent> events = List.of(
                event(0, 0, 1, 0, 0, false),
                event(0, 0, 1, 0, 1, false),
                event(2, 1, 2, 1, 2, false));
        assertEquals(4, AiPointsService.flooredTotal(events));
    }

    @Test
    void cupEventsUseCupScoring() {
        List<TipEvent> events = List.of(
                event(0, 0, 2, 1, 0, true),
                event(1, 0, 2, 1, 1, true));
        assertEquals(1, AiPointsService.flooredTotal(events));
    }

    @Test
    void emptySeasonHasNoPoints() {
        assertEquals(0, AiPointsService.flooredTotal(List.of()));
    }

    @Test
    void weeklyPointsSumFinishedTipsAndSkipMatchesWithoutTip() {
        when(matchService.findAllByWeekId(7)).thenReturn(List.of(
                match(1, "ft", 2, 1),
                match(2, "ft", 0, 0),
                match(3, "ns", null, null)));
        when(recommender.kickoffScoresByMatchIds(any())).thenReturn(Map.of(1, new int[]{2, 1}));
        assertEquals(4, service.weeklyFinishedPoints(7));
    }

    @Test
    void weeklyPointsNullWithoutFinishedTips() {
        when(matchService.findAllByWeekId(7)).thenReturn(List.of(match(1, "ft", 2, 1)));
        when(recommender.kickoffScoresByMatchIds(any())).thenReturn(Map.of());
        assertNull(service.weeklyFinishedPoints(7));

        when(matchService.findAllByWeekId(8)).thenReturn(List.of(match(1, "ns", null, null)));
        assertNull(service.weeklyFinishedPoints(8));
    }

    @Test
    void liveWeekPointsCountOnlyLiveMatchesWithTip() {
        when(matchService.findAllByWeekId(7)).thenReturn(List.of(
                match(1, "2H", 1, 0),
                match(2, "ft", 2, 1)));
        when(recommender.kickoffScoresByMatchIds(any())).thenReturn(Map.of(
                1, new int[]{1, 0},
                2, new int[]{2, 1}));
        assertEquals(4, service.liveWeekPoints(7));
    }

    @Test
    void liveCupPointsUseCupScoring() {
        when(cupMatchDao.findOnline()).thenReturn(List.of(
                cup(5, "2H", 2, 1),
                cup(6, "2H", null, null)));
        when(cupTipDao.kickoffScoresByCupMatchIds(any())).thenReturn(Map.of(5, new int[]{1, 0}));
        assertEquals(1, service.liveCupPoints());

        when(cupMatchDao.findOnline()).thenReturn(List.of());
        assertNull(service.liveCupPoints());
    }

    @Test
    void seasonFlooredPointsMergeEplAndCupChronologically() {
        when(statsDao.findFrozenTipEventsForCurrentSeason()).thenReturn(List.of(
                event(0, 0, 1, 0, 0, false),
                event(2, 1, 2, 1, 40, false)));
        when(cupTipDao.findFinishedTipEvents()).thenReturn(List.of(
                event(1, 0, 2, 0, 20, true)));
        assertEquals(5, service.seasonFlooredPoints());
    }

    @Test
    void seasonFlooredPointsNullWhenNoTips() {
        when(statsDao.findFrozenTipEventsForCurrentSeason()).thenReturn(List.of());
        when(cupTipDao.findFinishedTipEvents()).thenReturn(List.of());
        assertNull(service.seasonFlooredPoints());
    }
}
