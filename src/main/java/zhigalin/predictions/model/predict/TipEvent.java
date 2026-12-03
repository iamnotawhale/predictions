package zhigalin.predictions.model.predict;

import java.time.LocalDateTime;

public record TipEvent(
        LocalDateTime at,
        long sequence,
        int tipHome,
        int tipAway,
        int actualHome,
        int actualAway,
        boolean cup
) {
}
