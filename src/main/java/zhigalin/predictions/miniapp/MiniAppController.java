package zhigalin.predictions.miniapp;

import java.util.List;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.ProfileTeamPredictionsResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.CupTipResponse;
import zhigalin.predictions.recommender.model.TipTrackRecord;
import zhigalin.predictions.miniapp.admin.AdminCupMatchService;
import zhigalin.predictions.miniapp.admin.AdminDataService;
import zhigalin.predictions.miniapp.admin.AdminMatchService;
import zhigalin.predictions.miniapp.admin.AdminPredictionService;
import zhigalin.predictions.miniapp.admin.AdminUserService;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.ActionResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminColumnItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminCupMatchDetailResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminMatchDetailResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminMatchListItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminMatchPatchRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminPredictionDeleteRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminPredictionListItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminPredictionUpsertRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminUserDetailResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminUserItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminRowMutationResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminRowSaveRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminTableItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.AdminTableRowsResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.BettingRecommenderRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.ClientLogRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.CupCompetitionItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.CupReviewResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.CrowdMeterResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.H2hItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.LeaderboardResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.LiveMatchDetailsResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.MatchItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.MatchInsightsResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.MatchRecommendationResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.PointsChartResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.PredictRequest;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.ProfileResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.ProfileStatsResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.StandingItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.TeamMatchesResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.TeamProfileResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.TodayMatchesResponse;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.WeekItem;
import zhigalin.predictions.miniapp.dto.MiniAppDtos.WeekReviewResponse;
import zhigalin.predictions.service.api.TeamLogoCacheService;

@RestController
@RequestMapping("/api/miniapp")
public class MiniAppController {

    private static final Logger log = LoggerFactory.getLogger("server");

    private final TelegramWebAppAuthService authService;
    private final MiniAppService miniAppService;
    private final MiniAppProperties miniAppProperties;
    private final TeamLogoCacheService teamLogoCacheService;
    private final AdminDataService adminDataService;
    private final AdminMatchService adminMatchService;
    private final AdminCupMatchService adminCupMatchService;
    private final AdminPredictionService adminPredictionService;
    private final AdminUserService adminUserService;

    public MiniAppController(
            TelegramWebAppAuthService authService,
            MiniAppService miniAppService,
            MiniAppProperties miniAppProperties,
            TeamLogoCacheService teamLogoCacheService,
            AdminDataService adminDataService,
            AdminMatchService adminMatchService,
            AdminCupMatchService adminCupMatchService,
            AdminPredictionService adminPredictionService,
            AdminUserService adminUserService
    ) {
        this.authService = authService;
        this.miniAppService = miniAppService;
        this.miniAppProperties = miniAppProperties;
        this.teamLogoCacheService = teamLogoCacheService;
        this.adminDataService = adminDataService;
        this.adminMatchService = adminMatchService;
        this.adminCupMatchService = adminCupMatchService;
        this.adminPredictionService = adminPredictionService;
        this.adminUserService = adminUserService;
    }

    @GetMapping("/profile")
    public ProfileResponse profile(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.profile(requireTelegramId(initData));
    }

    @GetMapping("/profile/stats")
    public ProfileStatsResponse profileStats(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.profileStats(requireTelegramId(initData));
    }

    @GetMapping("/profile/team/{teamCode}")
    public ProfileTeamPredictionsResponse profileTeamPredictions(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String teamCode
    ) {
        return miniAppService.profileTeamPredictions(requireTelegramId(initData), teamCode);
    }

    @PostMapping(
            value = "/profile/betting-recommender",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ActionResponse setBettingRecommender(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestBody BettingRecommenderRequest request
    ) {
        return miniAppService.setBettingRecommender(requireTelegramId(initData), request.enabled());
    }

    @PostMapping(value = "/admin/betting-recommender/refresh", produces = MediaType.APPLICATION_JSON_VALUE)
    public ActionResponse refreshBettingRecommendations(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam(required = false) Integer weekId
    ) {
        return miniAppService.refreshBettingRecommendations(requireTelegramId(initData), weekId);
    }

    @PostMapping(value = "/admin/match-narrative/generate", produces = MediaType.APPLICATION_JSON_VALUE)
    public ActionResponse generateMatchNarratives(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam(required = false) Integer weekId
    ) {
        return miniAppService.generateMatchNarratives(requireTelegramId(initData), weekId);
    }

    @GetMapping("/admin/data/tables")
    public List<AdminTableItem> adminTables(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return adminDataService.listTables(requireTelegramIdForAdmin(initData));
    }

    @GetMapping("/admin/data/{tableId}/columns")
    public List<AdminColumnItem> adminTableColumns(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String tableId
    ) {
        return adminDataService.listColumns(requireTelegramIdForAdmin(initData), tableId);
    }

    @GetMapping("/admin/data/{tableId}/rows")
    public AdminTableRowsResponse adminTableRows(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String tableId,
            @RequestParam(defaultValue = "50") int limit,
            @RequestParam(defaultValue = "0") int offset,
            @RequestParam(required = false) String q
    ) {
        return adminDataService.listRows(requireTelegramIdForAdmin(initData), tableId, limit, offset, q);
    }

    @PutMapping("/admin/data/{tableId}/row")
    public AdminRowMutationResponse adminSaveRow(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String tableId,
            @RequestBody AdminRowSaveRequest body
    ) {
        return adminDataService.saveRow(
                requireTelegramIdForAdmin(initData),
                tableId,
                body.values(),
                body.primaryKey(),
                body.mode()
        );
    }

    @DeleteMapping("/admin/data/{tableId}/row")
    public AdminRowMutationResponse adminDeleteRow(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String tableId,
            @RequestBody AdminRowSaveRequest body
    ) {
        return adminDataService.deleteRow(requireTelegramIdForAdmin(initData), tableId, body.primaryKey());
    }

    @GetMapping("/admin/matches")
    public List<AdminMatchListItem> adminVisualMatches(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam int weekId
    ) {
        return adminMatchService.listMatches(requireTelegramIdForAdmin(initData), weekId);
    }

    @GetMapping("/admin/matches/{publicId}")
    public AdminMatchDetailResponse adminVisualMatch(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int publicId
    ) {
        return adminMatchService.getMatch(requireTelegramIdForAdmin(initData), publicId);
    }

    @PatchMapping("/admin/matches/{publicId}")
    public AdminRowMutationResponse adminVisualPatchMatch(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int publicId,
            @RequestBody AdminMatchPatchRequest body
    ) {
        return adminMatchService.patchMatch(requireTelegramIdForAdmin(initData), publicId, body);
    }

    @GetMapping("/admin/cup-matches/today")
    public List<AdminMatchListItem> adminVisualCupToday(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return adminCupMatchService.listToday(requireTelegramIdForAdmin(initData));
    }

    @GetMapping("/admin/cup-matches/{publicId}")
    public AdminCupMatchDetailResponse adminVisualCupMatch(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int publicId
    ) {
        return adminCupMatchService.getMatch(requireTelegramIdForAdmin(initData), publicId);
    }

    @PatchMapping("/admin/cup-matches/{publicId}")
    public AdminRowMutationResponse adminVisualPatchCup(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int publicId,
            @RequestBody AdminMatchPatchRequest body
    ) {
        return adminCupMatchService.patchMatch(requireTelegramIdForAdmin(initData), publicId, body);
    }

    @GetMapping("/admin/predictions")
    public List<AdminPredictionListItem> adminVisualListPredictions(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam String scope,
            @RequestParam(required = false) Integer weekId,
            @RequestParam(required = false) Integer userId
    ) {
        return adminPredictionService.list(requireTelegramIdForAdmin(initData), scope, weekId, userId);
    }

    @PutMapping("/admin/predictions")
    public AdminRowMutationResponse adminVisualUpsertPrediction(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestBody AdminPredictionUpsertRequest body
    ) {
        return adminPredictionService.upsert(requireTelegramIdForAdmin(initData), body);
    }

    @DeleteMapping("/admin/predictions")
    public AdminRowMutationResponse adminVisualDeletePrediction(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestBody AdminPredictionDeleteRequest body
    ) {
        return adminPredictionService.delete(requireTelegramIdForAdmin(initData), body);
    }

    @GetMapping("/admin/users")
    public List<AdminUserItem> adminVisualUsers(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return adminUserService.listUsers(requireTelegramIdForAdmin(initData));
    }

    @GetMapping("/admin/users/{userId}")
    public AdminUserDetailResponse adminVisualUser(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int userId
    ) {
        return adminUserService.getUser(requireTelegramIdForAdmin(initData), userId);
    }

    @GetMapping("/weeks")
    public List<WeekItem> weeks(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.weeks(requireTelegramId(initData));
    }

    @GetMapping("/weeks/{weekId}/matches")
    public List<MatchItem> weekMatches(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int weekId
    ) {
        return miniAppService.weekMatches(requireTelegramId(initData), weekId);
    }

    @GetMapping("/weeks/{weekId}/my-predictions")
    public List<MatchItem> myPredictions(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int weekId
    ) {
        return miniAppService.myPredictions(requireTelegramId(initData), weekId);
    }

    @GetMapping("/match/{homeCode}/{awayCode}")
    public MatchItem match(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String homeCode,
            @PathVariable String awayCode
    ) {
        return miniAppService.match(requireTelegramId(initData), homeCode, awayCode);
    }

    @GetMapping(value = "/match/{homeCode}/{awayCode}/recommendation", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<MatchRecommendationResponse> matchRecommendation(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String homeCode,
            @PathVariable String awayCode
    ) {
        MatchRecommendationResponse body = miniAppService.matchRecommendation(
                requireTelegramId(initData), homeCode, awayCode
        );
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(body);
    }

    @GetMapping("/match/{homeCode}/{awayCode}/insights")
    public MatchInsightsResponse matchInsights(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String homeCode,
            @PathVariable String awayCode
    ) {
        return miniAppService.matchInsights(requireTelegramId(initData), homeCode, awayCode);
    }

    @GetMapping("/match/{homeCode}/{awayCode}/live-details")
    public LiveMatchDetailsResponse liveMatchDetails(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String homeCode,
            @PathVariable String awayCode
    ) {
        return miniAppService.liveMatchDetails(requireTelegramId(initData), homeCode, awayCode);
    }

    @GetMapping("/leaderboard")
    public LeaderboardResponse leaderboard(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam(required = false) Integer weekId
    ) {
        return miniAppService.leaderboard(requireTelegramId(initData), weekId);
    }

    @GetMapping("/standings")
    public List<StandingItem> standings(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.standings(requireTelegramId(initData));
    }

    @GetMapping("/team/{teamCode}")
    public TeamProfileResponse teamProfile(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String teamCode
    ) {
        return miniAppService.teamProfile(requireTelegramId(initData), teamCode);
    }

    @GetMapping("/team/{teamCode}/matches")
    public TeamMatchesResponse teamMatches(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String teamCode
    ) {
        return miniAppService.teamMatches(requireTelegramId(initData), teamCode);
    }

    @GetMapping("/h2h/{homeCode}/{awayCode}")
    public List<H2hItem> h2h(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String homeCode,
            @PathVariable String awayCode
    ) {
        return miniAppService.h2h(requireTelegramId(initData), homeCode, awayCode);
    }

    @GetMapping("/today")
    public TodayMatchesResponse today(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.todayMatches(requireTelegramId(initData));
    }

    @GetMapping("/cups/match/{cupMatchId}/tip")
    public CupTipResponse cupTip(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int cupMatchId
    ) {
        return miniAppService.cupTip(requireTelegramId(initData), cupMatchId);
    }

    @GetMapping("/cups/tip-track-record")
    public TipTrackRecord cupTipTrackRecord(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        requireTelegramId(initData);
        return miniAppService.cupTipTrackRecord();
    }

    @GetMapping("/cups")
    public List<CupCompetitionItem> cups(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.cupCompetitions(requireTelegramId(initData));
    }

    @GetMapping("/cups/{competition}/matches")
    public List<MatchItem> cupMatches(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String competition
    ) {
        return miniAppService.cupMatches(requireTelegramId(initData), competition);
    }

    @GetMapping("/cups/{competition}/review")
    public CupReviewResponse cupReview(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable String competition
    ) {
        return miniAppService.cupReview(requireTelegramId(initData), competition);
    }

    @GetMapping("/cups/match/{publicId}/live-details")
    public LiveMatchDetailsResponse cupLiveDetails(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int publicId
    ) {
        return miniAppService.liveCupMatchDetails(requireTelegramId(initData), publicId);
    }

    @GetMapping("/match/{matchId}/crowd")
    public CrowdMeterResponse crowd(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int matchId
    ) {
        return miniAppService.crowdMeter(requireTelegramId(initData), matchId);
    }

    @GetMapping("/weeks/{weekId}/review")
    public WeekReviewResponse weekReview(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @PathVariable int weekId,
            @RequestParam(value = "login", required = false) String login
    ) {
        return miniAppService.weekReviewForLogin(requireTelegramId(initData), weekId, login);
    }

    @GetMapping("/chart")
    public PointsChartResponse chart(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData
    ) {
        return miniAppService.pointsChart(requireTelegramId(initData));
    }

    @PostMapping(
            value = "/predictions",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ActionResponse savePrediction(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestBody PredictRequest request
    ) {
        return miniAppService.savePrediction(requireTelegramId(initData), request);
    }

    @PostMapping(
            value = "/client-log",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE
    )
    public ActionResponse clientLog(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestBody ClientLogRequest request
    ) {
        String telegramId = resolveTelegramIdForLog(initData);
        String level = safe(request.level(), 12).toUpperCase();
        String event = safe(request.event(), 80);
        String details = safe(request.details(), 400);
        String href = safe(request.href(), 300);
        String ua = safe(request.userAgent(), 200);
        String message = "MiniApp client log: tgId={}, event={}, href={}, details={}, ua={}";

        if ("ERROR".equals(level)) {
            log.error(message, telegramId, event, href, details, ua);
        } else if ("WARN".equals(level)) {
            log.warn(message, telegramId, event, href, details, ua);
        } else {
            log.info(message, telegramId, event, href, details, ua);
        }
        return new ActionResponse(true, "ok");
    }

    @DeleteMapping("/predictions")
    public ActionResponse deletePrediction(
            @RequestHeader(value = "X-Telegram-Init-Data", required = false) String initData,
            @RequestParam(required = false) String homeCode,
            @RequestParam(required = false) String awayCode,
            @RequestParam(required = false) Integer cupMatchId,
            @RequestParam(required = false) Integer bonusMatchId
    ) {
        String telegramId = requireTelegramId(initData);
        Integer cupId = cupMatchId != null ? cupMatchId : bonusMatchId;
        if (cupId != null) {
            return miniAppService.deleteCupPrediction(telegramId, cupId);
        }
        return miniAppService.deletePrediction(telegramId, homeCode, awayCode);
    }

    /** Public (no Telegram auth) — used as {@code <img src>}; long-lived browser cache. */
    @GetMapping(value = "/logos/{teamId}.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> teamLogo(@PathVariable int teamId) {
        byte[] bytes = teamLogoCacheService.bytesForTeam(teamId);
        if (bytes == null || bytes.length == 0) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic().immutable())
                .contentType(MediaType.IMAGE_PNG)
                .body(bytes);
    }

    @GetMapping(value = "/logos/r/{hash}.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> remoteLogo(@PathVariable String hash) {
        byte[] bytes = teamLogoCacheService.bytesForRemoteHash(hash);
        if (bytes == null || bytes.length == 0) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(30, TimeUnit.DAYS).cachePublic().immutable())
                .contentType(MediaType.IMAGE_PNG)
                .body(bytes);
    }

    @ExceptionHandler(MiniAppException.class)
    public ResponseEntity<ActionResponse> handleMiniApp(MiniAppException ex) {
        log.warn("MiniApp handled error: status={}, message={}", ex.getStatus(), ex.getMessage());
        return ResponseEntity.status(ex.getStatus()).body(new ActionResponse(false, ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ActionResponse> handleUnknown(Exception ex) {
        log.error("MiniApp unhandled exception: {}", ex.getMessage(), ex);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(new ActionResponse(false, "Внутренняя ошибка сервера."));
    }

    private String requireTelegramId(String initData) {
        if (miniAppProperties.isDevMode()) {
            String devId = miniAppProperties.getDevTelegramId();
            if (devId != null && !devId.isBlank()) {
                return devId;
            }
        }
        if (initData != null && !initData.isBlank()) {
            String telegramId = authService.parseUserId(initData);
            if (telegramId != null) {
                return telegramId;
            }
        }
        throw new MiniAppException(HttpStatus.UNAUTHORIZED.value(), "Недействительные данные Telegram.");
    }

    private String requireTelegramIdForAdmin(String initData) {
        if (initData == null || initData.isBlank()) {
            throw new MiniAppException(HttpStatus.UNAUTHORIZED.value(), "Недействительные данные Telegram.");
        }
        String telegramId = authService.parseUserId(initData);
        if (telegramId == null) {
            throw new MiniAppException(HttpStatus.UNAUTHORIZED.value(), "Недействительные данные Telegram.");
        }
        return telegramId;
    }

    private String resolveTelegramIdForLog(String initData) {
        if (miniAppProperties.isDevMode()) {
            String devId = miniAppProperties.getDevTelegramId();
            if (devId != null && !devId.isBlank()) {
                return devId;
            }
        }
        if (initData == null || initData.isBlank()) {
            return "n/a";
        }
        String parsed = authService.parseUserId(initData);
        return parsed == null || parsed.isBlank() ? "unknown" : parsed;
    }

    private static String safe(String value, int maxLen) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}
