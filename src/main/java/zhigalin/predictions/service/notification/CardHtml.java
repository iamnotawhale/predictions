package zhigalin.predictions.service.notification;

import static zhigalin.predictions.service.notification.CardRenderModels.*;

import java.io.InputStream;
import java.util.List;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.ClassPathResource;

/** Pure HTML builders for notification cards (no I/O except loading the shared stylesheet). */
final class CardHtml {

    /** Card looks selectable at runtime; see {@code notification-cards/styles.css}. */
    static final List<String> STYLES = List.of("classic", "broadcast", "paper", "pitch");

    /** Used until {@link CardStyleSettings} applies the configured / stored choice. */
    static final String DEFAULT_STYLE = "broadcast";

    private static volatile String style = DEFAULT_STYLE;

    private CardHtml() {
    }

    /** Unknown names fall back to {@link #DEFAULT_STYLE}. */
    static void useStyle(String name) {
        String n = name == null ? "" : name.trim().toLowerCase(java.util.Locale.ROOT);
        style = STYLES.contains(n) ? n : DEFAULT_STYLE;
    }

    static String style() {
        return style;
    }

    /** Pixels available for sections inside the 1080px card, after badge, heading and footer. */
    private static final int TODAY_BUDGET_PX = 660;

    /**
     * Picks a layout density so any realistic day fits the fixed-height card:
     * {@code ""} (roomy), {@code "density-compact"} or {@code "density-tight"}.
     * Per-size heights mirror the CSS in base.css.
     */
    static String todayDensity(TodayCard card) {
        int sections = card.sections().size();
        int rows = card.sections().stream().mapToInt(sec -> sec.rows().size()).sum();
        if (sections * 98 + rows * 112 <= TODAY_BUDGET_PX) {
            return "";
        }
        if (sections * 62 + rows * 68 <= TODAY_BUDGET_PX) {
            return "density-compact";
        }
        return "density-tight";
    }

    static String buildTodayHtml(TodayCard card) {
        StringBuilder sections = new StringBuilder();
        for (TodaySection section : card.sections()) {
            sections.append("<section class=\"sheet\" data-accent=\"").append(escapeAttr(section.accent())).append("\">");
            sections.append("<h2 class=\"section-title\">").append(escape(section.title())).append("</h2>");
            for (TodayRow row : section.rows()) {
                sections.append("<div class=\"match-row\">")
                        .append(img(row.homeLogoSrc()))
                        .append("<div class=\"code home\">").append(escape(row.homeCode())).append("</div>")
                        .append("<div class=\"center-pill\">").append(escape(row.kickoff())).append("</div>")
                        .append("<div class=\"code away\">").append(escape(row.awayCode())).append("</div>")
                        .append(img(row.awayLogoSrc()))
                        .append("</div>");
            }
            sections.append("</section>");
        }
        return shell("epl",
                "<div class=\"badge\">TODAY</div>"
                + "<h1 class=\"heading\">Сегодняшние матчи</h1>"
                + sections
                + "<div class=\"foot\">predictions</div>",
                ("card-narrow " + todayDensity(card)).trim());
    }

    static String buildReminderHtml(ReminderCard card) {
        StringBuilder h2h = new StringBuilder("<div class=\"h2h-grid\">");
        if (card.h2h().isEmpty()) {
            h2h.append("<div class=\"hint-empty\">нет данных</div>");
        } else {
            for (H2hChip chip : card.h2h()) {
                h2h.append("<div class=\"h2h-chip\">")
                        .append(imgSm(chip.homeLogoSrc()))
                        .append("<span class=\"chip-score\">").append(escape(chip.score())).append("</span>")
                        .append(imgSm(chip.awayLogoSrc()))
                        .append("</div>");
            }
        }
        h2h.append("</div>");

        StringBuilder formHome = new StringBuilder("<div class=\"form-col\">");
        for (FormChip chip : card.homeForm()) {
            formHome.append(formChipHtml(chip, false));
        }
        if (card.homeForm().isEmpty()) {
            formHome.append("<div class=\"hint-empty\">—</div>");
        }
        formHome.append("</div>");

        StringBuilder formAway = new StringBuilder("<div class=\"form-col form-col-away\">");
        for (FormChip chip : card.awayForm()) {
            formAway.append(formChipHtml(chip, true));
        }
        if (card.awayForm().isEmpty()) {
            formAway.append("<div class=\"hint-empty\">—</div>");
        }
        formAway.append("</div>");

        return shell(card.accent(),
                "<div class=\"card-inner reminder\">"
                + "<div class=\"badge\">" + escape(card.badge()) + "</div>"
                + "<h1 class=\"heading heading-sm\">Не проставлен прогноз"
                + (card.weekBonus() ? "<span class=\"badge-bonus reminder-bonus\">бонус</span>" : "")
                + "</h1>"
                + "<div class=\"block-label\">head to head</div>"
                + h2h
                + "<div class=\"match-banner\">"
                + imgClass(card.homeLogoSrc(), "banner-logo")
                + "<div class=\"match-bar sheet\">"
                + "<span class=\"code\">" + escape(card.homeCode()) + "</span>"
                + "<span class=\"kick\">" + escape(card.kickoff()) + "</span>"
                + "<span class=\"code\">" + escape(card.awayCode()) + "</span>"
                + "</div>"
                + imgClass(card.awayLogoSrc(), "banner-logo")
                + "</div>"
                + "<div class=\"form-band\">"
                + formHome
                + "<div class=\"block-label form-mid-label\">last 5</div>"
                + formAway
                + "</div>"
                + "<div class=\"odds odds-compact\">"
                + oddCell("1", card.homeOdd()) + oddCell("X", card.drawOdd()) + oddCell("2", card.awayOdd())
                + "</div>"
                + "</div>"
                + "<div class=\"foot\">predictions</div>");
    }

    private static String formChipHtml(FormChip chip, boolean awaySide) {
        StringBuilder sb = new StringBuilder("<div class=\"form-chip\">");
        if (awaySide) {
            sb.append("<span class=\"chip-score\">").append(escape(chip.score())).append("</span>")
                    .append(imgSm(chip.opponentLogoSrc()));
        } else {
            sb.append(imgSm(chip.opponentLogoSrc()))
                    .append("<span class=\"chip-score\">").append(escape(chip.score())).append("</span>");
        }
        sb.append("</div>");
        return sb.toString();
    }

    private static String imgSm(String src) {
        if (src == null || src.isBlank()) {
            return "<div class=\"logo-sm stub\"></div>";
        }
        return "<img class=\"logo-sm\" src=\"" + escapeAttr(src) + "\" alt=\"\"/>";
    }

    private static String imgClass(String src, String cssClass) {
        if (src == null || src.isBlank()) {
            return "<div class=\"" + cssClass + " stub\"></div>";
        }
        return "<img class=\"" + cssClass + "\" src=\"" + escapeAttr(src) + "\" alt=\"\"/>";
    }

    static String buildResultHtml(ResultCard card) {
        StringBuilder results = new StringBuilder();
        for (ResultLine line : card.results()) {
            results.append("<div class=\"result-line")
                    .append(line.ai() ? " ai" : "")
                    .append(line.weekBonus() ? " week-bonus" : "")
                    .append("\"><span class=\"result-who\">")
                    .append(escape(line.login())).append(" ")
                    .append(escape(line.predict()));
            if (line.weekBonus()) {
                results.append("<span class=\"badge-bonus\">бонус</span>");
            }
            results.append("</span><span class=\"pts\">").append(line.points()).append("</span></div>");
        }
        return shell(card.accent(),
                "<div class=\"badge\">" + escape(card.badge()) + "</div>"
                + "<h1 class=\"heading\">Матч окончен</h1>"
                + "<div class=\"sheet hero\">"
                + "<div class=\"hero-side\">" + img(card.homeLogoSrc())
                + "<div class=\"code\">" + escape(card.homeCode()) + "</div></div>"
                + "<div class=\"hero-center\"><div class=\"score\">" + escape(card.score()) + "</div></div>"
                + "<div class=\"hero-side\">" + img(card.awayLogoSrc())
                + "<div class=\"code\">" + escape(card.awayCode()) + "</div></div>"
                + "</div>"
                + (results.isEmpty() ? "" : "<div class=\"sheet\"><div class=\"results\">" + results + "</div></div>")
                + "<div class=\"foot\">predictions</div>",
                "card-narrow");
    }

    static String buildWeeklyHtml(WeeklyCard card) {
        StringBuilder rows = new StringBuilder("<div class=\"weekly-list\">");
        for (WeeklyRow row : card.rows()) {
            String placeClass = row.place() <= 3 ? " p" + row.place() : "";
            rows.append("<div class=\"weekly-row").append(placeClass).append("\">")
                    .append("<div class=\"weekly-place\">").append(row.place()).append("</div>")
                    .append("<div class=\"weekly-login\">").append(escape(row.login())).append("</div>")
                    .append("<div class=\"weekly-pts\">").append(row.points()).append("</div>")
                    .append("</div>");
        }
        if (card.aiPoints() != null) {
            rows.append("<div class=\"weekly-row weekly-ai\">")
                    .append("<div class=\"weekly-login\">").append(Result.AI_LOGIN).append("</div>")
                    .append("<div class=\"weekly-pts\">").append(card.aiPoints()).append("</div>")
                    .append("</div>");
        }
        rows.append("</div>");
        return shell("epl",
                "<div class=\"badge\">WEEK " + card.weekId() + "</div>"
                + "<h1 class=\"heading\">Результаты " + card.weekId() + " тура</h1>"
                + rows
                + "<div class=\"foot\">predictions</div>",
                "card-narrow");
    }

    static String buildYourPredictHtml(YourPredictCard card) {
        return shell("epl",
                "<div class=\"badge\">" + escape(card.weekLabel()) + "</div>"
                + "<h1 class=\"heading\">Твой прогноз</h1>"
                + "<p class=\"sub\">kickoff " + escape(card.kickoff()) + "</p>"
                + "<div class=\"sheet hero\">"
                + "<div class=\"hero-side\">" + img(card.homeLogoSrc())
                + "<div class=\"code\">" + escape(card.homeCode()) + "</div></div>"
                + "<div class=\"hero-center\"><div class=\"score\">" + escape(card.predictScore()) + "</div></div>"
                + "<div class=\"hero-side\">" + img(card.awayLogoSrc())
                + "<div class=\"code\">" + escape(card.awayCode()) + "</div></div>"
                + "</div>"
                + "<div class=\"predict-banner\">Сохранено</div>"
                + "<div class=\"foot\">predictions</div>",
                "card-narrow");
    }

    private static String oddCell(String label, String val) {
        return "<div class=\"odd-cell\"><div class=\"label\">" + label + "</div><div class=\"val\">"
               + escape(val) + "</div></div>";
    }

    private static String img(String src) {
        if (src == null || src.isBlank()) {
            return "<div class=\"stub\"></div>";
        }
        return "<img src=\"" + escapeAttr(src) + "\" alt=\"\"/>";
    }

    static String shell(String accent, String body) {
        return shell(accent, body, null);
    }

    static String shell(String accent, String body, String layoutClass) {
        String css;
        try {
            css = readClasspath("notification-cards/base.css") + "\n" + readClasspath("notification-cards/styles.css");
        } catch (Exception e) {
            css = "body{background:#0b0910;color:#fff;font-family:sans-serif}";
        }
        String extra = (layoutClass != null && !layoutClass.isBlank()) ? (" " + layoutClass.trim()) : "";
        return """
                <!DOCTYPE html>
                <html lang="ru">
                <head>
                  <meta charset="utf-8"/>
                  <link rel="preconnect" href="https://fonts.googleapis.com"/>
                  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
                  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Manrope:wght@500;600;700&family=Unbounded:wght@600;700&display=swap" rel="stylesheet"/>
                  <style>%s</style>
                </head>
                <body>
                  <div class="card%s" data-accent="%s" data-style="%s">%s</div>
                </body>
                </html>
                """.formatted(css, extra, escapeAttr(accent), style, body);
    }

    static String readClasspath(String path) throws Exception {
        ClassPathResource res = new ClassPathResource(path);
        try (InputStream in = res.getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    static String escape(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    static String escapeAttr(String s) {
        return escape(s).replace("\"", "&quot;");
    }
}
