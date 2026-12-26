package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.event.AssignmentStatusChanged;
import com.medidispatch.core.event.CaseStatusChanged;
import com.medidispatch.core.event.DomainEvent;
import com.medidispatch.core.event.UnitAssigned;
import com.medidispatch.core.port.EventPublisher;
import java.sql.Timestamp;
import java.time.Instant;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The service's {@link EventPublisher}: turns what the engine announces into the grey lines of the case chat
 * ("als-3 is on its way", "This case is closed"). Events nobody needs to read about are dropped.
 * <p>
 * It replaced {@code InMemoryEventPublisher} in the service (Dec 6), which kept every event in a list that nothing
 * read and that grew for as long as the service ran. A line written inside a transaction that rolls back goes with
 * it, so no "ghost" lines.
 */
public class ChatEvents implements EventPublisher {

    /**
     * One line to add to a case's chat.
     *
     * @param caseId the case
     * @param at     when it happened
     * @param text   what to say
     */
    record Line(String caseId, Instant at, String text) {}

    private final JdbcClient jdbc;

    /**
     * @param jdbc the app database
     */
    public ChatEvents(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void publish(DomainEvent event) {
        if (event == null) {
            throw new IllegalArgumentException("event is required");
        }
        Line line = lineFor(event);
        // a status event carries no role, so it is read from the stored trip (saved and flushed before publishing)
        if (line == null || (event instanceof AssignmentStatusChanged s && isBackup(s.assignmentId()))) {
            return;
        }
        jdbc.sql("""
                        INSERT INTO chat_messages (case_id, at, kind, name, role, text)
                        VALUES (?, ?, 'EVENT', 'MediDispatch', 'SYSTEM', ?)""")
                .params(line.caseId(), Timestamp.from(line.at()), line.text())
                .update();
    }

    // a backup is only sent because contact was lost, which the help screen says and the chat does not
    private boolean isBackup(String tripId) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM assignments WHERE id = ? AND role = 'BACKUP')")
                .param(tripId)
                .query(Boolean.class)
                .single();
    }

    /**
     * What the chat says about an event.
     *
     * @param event what the engine announced
     * @return the line, or {@code null} for events the chat does not mention
     */
    static Line lineFor(DomainEvent event) {
        if (event instanceof UnitAssigned u && u.role() != AssignmentRole.BACKUP) {
            String text = u.role() == AssignmentRole.PRIMARY
                    ? plate(u.resourceId()) + " has been sent"
                    : plate(u.resourceId()) + " is coming to help too";
            return new Line(u.caseId(), u.occurredAt(), text);
        }
        if (event instanceof AssignmentStatusChanged s) {
            String text = switch (s.to()) {
                case EN_ROUTE -> plate(s.resourceId()) + " is on its way";
                case ARRIVED -> plate(s.resourceId()) + " has arrived";
                case TRANSPORTING -> plate(s.resourceId()) + " is taking the patient to hospital";
                case DONE -> plate(s.resourceId()) + " has finished";
                case FAILED -> plate(s.resourceId()) + " can't make it; another unit is being sent";
                case CANCELLED -> plate(s.resourceId()) + " was called away; another unit is being sent";
                default -> null;
            };
            return text == null ? null : new Line(s.caseId(), s.occurredAt(), text);
        }
        if (event instanceof CaseStatusChanged c) {
            String text = switch (c.to()) {
                case CLOSED -> "This case is closed. The chat is read-only now.";
                case CANCELLED -> "Help was called off.";
                default -> null;
            };
            return text == null ? null : new Line(c.caseId(), c.occurredAt(), text);
        }
        return null;
    }

    /** A unit as its plate reads on the member's screen: "als-3" becomes "ALS-3". */
    private static String plate(String resourceId) {
        return resourceId.toUpperCase(java.util.Locale.ROOT);
    }
}
