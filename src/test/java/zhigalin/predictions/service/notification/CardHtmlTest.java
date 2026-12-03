package zhigalin.predictions.service.notification;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static zhigalin.predictions.service.notification.CardRenderModels.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CardHtmlTest {

    @org.junit.jupiter.api.BeforeEach
    void classicByDefault() {
        CardHtml.useStyle("classic");
    }

    @org.junit.jupiter.api.AfterEach
    void restoreDefault() {
        CardHtml.useStyle(CardHtml.DEFAULT_STYLE);
    }

    private static int count(String haystack, String needle) {
        int n = 0;
        for (int i = haystack.indexOf(needle); i >= 0; i = haystack.indexOf(needle, i + 1)) {
            n++;
        }
        return n;
    }

    @Test
    void escapeHandlesHtmlSpecialsAndNull() {
        assertEquals("", CardHtml.escape(null));
        assertEquals("a &amp; b &lt;i&gt;", CardHtml.escape("a & b <i>"));
        assertEquals("say &quot;hi&quot;", CardHtml.escapeAttr("say \"hi\""));
    }

    @Test
    void shellWrapsBodyWithAccentAndLayoutClass() {
        String html = CardHtml.shell("eng.fa", "<p>x</p>", "card-narrow");
        assertTrue(html.contains("<div class=\"card card-narrow\" data-accent=\"eng.fa\" data-style=\"classic\"><p>x</p></div>"));
        assertTrue(html.contains("<style>"));
        assertTrue(html.contains("--accent"), "base.css should be inlined");
        assertTrue(CardHtml.shell("epl", "b").contains("<div class=\"card\" data-accent=\"epl\" data-style=\"classic\">"));
    }

    @Test
    void shellEscapesAccent() {
        assertTrue(CardHtml.shell("a\"b", "x").contains("data-accent=\"a&quot;b\""));
    }

    @Test
    void todayCardRendersOneRowPerMatchAndStubsForMissingLogos() {
        TodayCard card = new TodayCard(List.of(
                new TodaySection("WEEK 5", "epl", List.of(
                        new TodayRow("MCI", "ARS", "", "data:image/png;base64,AAAA", "17:30"),
                        new TodayRow("LIV", "CHE", "", "", "20:00")))));
        String html = CardHtml.buildTodayHtml(card);
        assertEquals(2, count(html, "class=\"match-row\""));
        assertTrue(html.contains("<section class=\"sheet\" data-accent=\"epl\">"));
        assertTrue(html.contains("WEEK 5"));
        assertTrue(html.contains(">17:30<"));
        assertEquals(3, count(html, "class=\"stub\""));
        assertEquals(1, count(html, "<img "));
    }

    @Test
    void resultCardShowsAiRowFirstAndFlagsWeekBonus() {
        ResultCard base = new ResultCard("epl", "EPL · FULL TIME", "MCI", "MUN", "", "", "2:1",
                List.of(new ResultLine("nik", "2:1", 3), new ResultLine("max", "1:1", 1, true)));
        String without = CardHtml.buildResultHtml(base);
        assertFalse(without.contains("ai-line"));
        assertFalse(without.contains("result-line ai"));
        assertEquals(1, count(without, "<span class=\"badge-bonus\">"));
        assertTrue(without.contains("result-line week-bonus"));

        ResultCard withAi = new ResultCard("epl", "x", "MCI", "MUN", "", "", "2:1",
                List.of(new ResultLine("AI", "1:1", 2, false, true)));
        String html = CardHtml.buildResultHtml(withAi);
        assertTrue(html.contains("<div class=\"result-line ai\"><span class=\"result-who\">AI 1:1</span>"
                + "<span class=\"pts\">2</span></div>"));

        ResultCard empty = new ResultCard("epl", "x", "MCI", "MUN", "", "", "2:1", List.of());
        assertFalse(CardHtml.buildResultHtml(empty).contains("class=\"results\""), "no results panel for empty list");
    }

    @Test
    void weeklyCardTintsOnlyTopThree() {
        WeeklyCard card = new WeeklyCard(7, List.of(
                new WeeklyRow(1, "NIK", 12), new WeeklyRow(2, "MAX", 10),
                new WeeklyRow(3, "ALE", 8), new WeeklyRow(4, "IVA", 5)));
        String html = CardHtml.buildWeeklyHtml(card);
        assertTrue(html.contains("weekly-row p1"));
        assertTrue(html.contains("weekly-row p3"));
        assertFalse(html.contains("p4"));
        assertTrue(html.contains("Результаты 7 тура"));
    }

    @Test
    void weeklyRowsPlaceAiInTheRanking() {
        Map<String, Integer> users = new LinkedHashMap<>();
        users.put("NIK", 12);
        users.put("MAX", 10);
        users.put("ALE", 8);
        users.put("IVA", 5);

        assertEquals(List.of(
                new WeeklyRow(1, "AI", 14),
                new WeeklyRow(2, "NIK", 12),
                new WeeklyRow(3, "MAX", 10),
                new WeeklyRow(4, "ALE", 8),
                new WeeklyRow(5, "IVA", 5)), HtmlImageRenderer.weeklyRows(users, 14));

        List<WeeklyRow> withoutAi = HtmlImageRenderer.weeklyRows(users, null);
        assertEquals(4, withoutAi.size());
        assertFalse(withoutAi.stream().anyMatch(row -> "AI".equals(row.login())));
    }

    @Test
    void weeklyRowsKeepRealAiLoginInsteadOfSyntheticOne() {
        Map<String, Integer> users = new LinkedHashMap<>();
        users.put("ai", 3);
        users.put("bob", 2);

        assertEquals(List.of(
                new WeeklyRow(1, "AI", 3),
                new WeeklyRow(2, "BOB", 2)), HtmlImageRenderer.weeklyRows(users, 9));
    }

    @Test
    void reminderCardHandlesEmptyFormAndH2h() {
        ReminderCard card = new ReminderCard("epl", "PREDICT", "TOT", "AST", "", "", "14:30",
                "2.10", "3.50", "3.40", List.of(), List.of(), List.of(), true);
        String html = CardHtml.buildReminderHtml(card);
        assertTrue(html.contains("нет данных"));
        assertEquals(2, count(html, "hint-empty\">—<"));
        assertTrue(html.contains("<span class=\"badge-bonus reminder-bonus\">"));
        assertEquals(3, count(html, "class=\"odd-cell\""));
        assertTrue(html.contains("2.10"));
    }

    @Test
    void reminderCardShowsAiTipWhenPresent() {
        ReminderCard withAi = new ReminderCard("epl", "PREDICT", "TOT", "AST", "", "", "14:30",
                "2.10", "3.50", "3.40", List.of(), List.of(), List.of(), false, "1:2");
        String html = CardHtml.buildReminderHtml(withAi);
        String tip = "<div class=\"ai-tip\"><span class=\"ai-tip-label\">AI</span>"
                + "<span class=\"ai-tip-score\">1:2</span></div>";
        assertTrue(html.contains(tip));
        assertTrue(html.indexOf(tip) > html.indexOf("match-banner"));

        ReminderCard withoutAi = new ReminderCard("epl", "PREDICT", "TOT", "AST", "", "", "14:30",
                "2.10", "3.50", "3.40", List.of(), List.of(), List.of(), false);
        assertFalse(CardHtml.buildReminderHtml(withoutAi).contains(tip));
    }

    @Test
    void reminderFormChipsKeepSideOrdering() {
        FormChip chip = new FormChip("data:image/png;base64,AA", "2:1");
        ReminderCard card = new ReminderCard("epl", "P", "A", "B", "", "", "1", "1", "1", "1",
                List.of(chip), List.of(chip), List.of(), false);
        String html = CardHtml.buildReminderHtml(card);
        int homeImg = html.indexOf("form-col\"><div class=\"form-chip\"><img");
        int awayScore = html.indexOf("form-col form-col-away\"><div class=\"form-chip\"><span class=\"chip-score\">");
        assertTrue(homeImg >= 0, "home side: logo before score");
        assertTrue(awayScore >= 0, "away side: score before logo");
        assertFalse(html.contains("<span class=\"badge-bonus reminder-bonus\">"));
    }

    @Test
    void textIsEscapedInCards() {
        YourPredictCard card = new YourPredictCard("<A>", "B&B", "", "", "WEEK <1>", "10:00", "1:0");
        String html = CardHtml.buildYourPredictHtml(card);
        assertTrue(html.contains("&lt;A&gt;"));
        assertTrue(html.contains("B&amp;B"));
        assertFalse(html.contains("<A>"));
    }


    @Test
    void styleIsEmittedAndUnknownNamesFallBackToDefault() {
        try {
            CardHtml.useStyle("PAPER");
            assertTrue(CardHtml.shell("epl", "x").contains("data-style=\"paper\""));
            CardHtml.useStyle("nonsense");
            assertEquals(CardHtml.DEFAULT_STYLE, CardHtml.style());
            CardHtml.useStyle(null);
            assertEquals(CardHtml.DEFAULT_STYLE, CardHtml.style());
            for (String name : CardHtml.STYLES) {
                CardHtml.useStyle(name);
                assertTrue(CardHtml.shell("epl", "x").contains("data-style=\"" + name + "\""));
            }
        } finally {
            CardHtml.useStyle("classic");
        }
    }

    @Test
    void everyNonClassicStyleHasCssRules() {
        String css = CardHtml.shell("epl", "x");
        for (String name : CardHtml.STYLES) {
            if (!"classic".equals(name)) {
                assertTrue(css.contains(".card[data-style=\"" + name + "\"]"), name);
            }
        }
    }

    private static TodayCard day(int sections, int rowsEach) {
        List<TodayRow> rows = java.util.stream.IntStream.range(0, rowsEach)
                .mapToObj(i -> new TodayRow("AAA", "BBB", "", "", "20:00")).toList();
        return new TodayCard(java.util.stream.IntStream.range(0, sections)
                .mapToObj(i -> new TodaySection("S" + i, "epl", rows)).toList());
    }

    @Test
    void todayDensityGrowsTighterAsTheDayGetsLonger() {
        assertEquals("", CardHtml.todayDensity(day(1, 3)));
        assertEquals("", CardHtml.todayDensity(day(2, 2)));
        assertEquals("density-compact", CardHtml.todayDensity(day(2, 3)));
        assertEquals("density-compact", CardHtml.todayDensity(day(3, 2)));
        assertEquals("density-tight", CardHtml.todayDensity(day(2, 4)));
        assertEquals("density-tight", CardHtml.todayDensity(day(5, 2)));
        assertEquals("density-tight", CardHtml.todayDensity(day(2, 10)));
    }

    @Test
    void todayCardCarriesTheDensityClass() {
        assertTrue(CardHtml.buildTodayHtml(day(5, 2)).contains("card card-narrow density-tight"));
        assertTrue(CardHtml.buildTodayHtml(day(1, 1)).contains("class=\"card card-narrow\""));
    }
}
