package zhigalin.predictions.service.notification;

public record Result(String login, String predict, int point, boolean weekBonus, boolean ai) {

    public static final String AI_LOGIN = "AI";

    public Result(String login, String predict, int point) {
        this(login, predict, point, false, false);
    }

    public Result(String login, String predict, int point, boolean weekBonus) {
        this(login, predict, point, weekBonus, false);
    }
}
