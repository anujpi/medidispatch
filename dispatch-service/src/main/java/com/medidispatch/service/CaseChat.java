package com.medidispatch.service;

import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.service.api.TooFastException;
import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.Role;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * The case chat (member app step 5): one thread per case that the patient, their people, the crew on the way and the
 * control room all read and write, plus lines the app adds itself (see {@link ChatEvents}). Who may open a thread is
 * decided before this is called ({@code Access.chat}); this class decides who the sender is, keeps the rules (open
 * case, 1 to 500 characters, 20 a minute) and stores the messages.
 * <p>
 * A message never sends help by itself: "I feel worse" from the patient is only marked urgent, so the control room
 * sees it in red and decides.
 */
@Service
public class CaseChat {

    /** the longest message, in characters (the database checks it too) */
    public static final int MAX_LENGTH = 500;
    /** the most messages one person may send to one case in a minute */
    public static final int PER_MINUTE = 20;
    /** the most messages one read returns; a phone that is further behind catches up on its next poll */
    public static final int PAGE = 200;
    /** the patient's quick reply that is shown in red to the control room */
    static final String FEEL_WORSE = "I feel worse";

    /**
     * One line of a thread.
     *
     * @param seq    its place in the thread, and the cursor for {@code ?after=}
     * @param at     when it was written
     * @param kind   TEXT from a person, EVENT from the app
     * @param name   who wrote it ("Asha", "Suresh, driver", "Control room", "MediDispatch")
     * @param role   PATIENT, CREW, CIRCLE, CONTROL or SYSTEM
     * @param mine   written by the caller
     * @param urgent the patient said they feel worse
     * @param text   the message
     */
    public record Message(long seq, Instant at, String kind, String name, String role, boolean mine,
                          boolean urgent, String text) {}

    /**
     * A thread, or the part of it after a cursor.
     *
     * @param open     false once the case is closed or cancelled (read-only from then on)
     * @param messages oldest first
     */
    public record ChatThread(boolean open, List<Message> messages) {}

    private record Sender(String name, String role) {}

    private final JdbcClient jdbc;
    private final DispatchService service;
    private final Clock clock;

    /**
     * @param jdbc    the app database
     * @param service for the case, the unit's driver and the patient's name
     * @param clock   the time messages are stamped with
     */
    public CaseChat(JdbcClient jdbc, DispatchService service, Clock clock) {
        this.jdbc = jdbc;
        this.service = service;
        this.clock = clock;
    }

    /**
     * The messages of a case after a cursor, oldest first, at most {@link #PAGE}.
     *
     * @param caller who is reading (for {@code mine})
     * @param caseId the case
     * @param after  the last {@code seq} the caller has; 0 for the whole thread
     * @return whether it is open, and the newer messages
     * @throws NotFoundException for an unknown case
     */
    public ChatThread read(Caller caller, String caseId, long after) {
        CaseInfo c = caseOf(caseId);
        List<Message> messages = jdbc.sql("""
                        SELECT seq, at, kind, sender, name, role, urgent, text FROM chat_messages
                        WHERE case_id = ? AND seq > ? ORDER BY seq LIMIT ?""")
                .params(caseId, after, PAGE)
                .query((rs, n) -> new Message(rs.getLong("seq"), rs.getTimestamp("at").toInstant(),
                        rs.getString("kind"), rs.getString("name"), rs.getString("role"),
                        caller.phone().equals(rs.getString("sender")), rs.getBoolean("urgent"), rs.getString("text")))
                .list();
        return new ChatThread(isOpen(c), messages);
    }

    /**
     * Adds a message from the caller.
     *
     * @param caller who is writing (already allowed in this chat)
     * @param caseId the case
     * @param text   the message; surrounding spaces are dropped
     * @return the stored message
     * @throws NotFoundException        for an unknown case (404)
     * @throws IllegalStateException    once the case is closed or cancelled (409)
     * @throws IllegalArgumentException for an empty or too-long message (400)
     * @throws TooFastException         after {@link #PER_MINUTE} messages in the last minute (429)
     */
    public Message send(Caller caller, String caseId, String text) {
        CaseInfo c = caseOf(caseId);
        if (!isOpen(c)) {
            throw new IllegalStateException("This case is closed, so the chat is read-only.");
        }
        String clean = text == null ? "" : text.strip();
        if (clean.isEmpty()) {
            throw new IllegalArgumentException("Write something first.");
        }
        if (clean.length() > MAX_LENGTH) {
            throw new IllegalArgumentException("Keep it under " + MAX_LENGTH + " characters.");
        }
        Instant now = clock.instant();
        int lastMinute = jdbc.sql("SELECT count(*) FROM chat_messages WHERE case_id = ? AND sender = ? AND at > ?")
                .params(caseId, caller.phone(), Timestamp.from(now.minusSeconds(60)))
                .query(Integer.class)
                .single();
        if (lastMinute >= PER_MINUTE) {
            throw new TooFastException("That's a lot of messages at once. Wait a moment, then send again.");
        }
        Sender who = senderOf(caller, c);
        boolean urgent = who.role().equals("PATIENT") && clean.equalsIgnoreCase(FEEL_WORSE);
        long seq = jdbc.sql("""
                        INSERT INTO chat_messages (case_id, at, kind, sender, name, role, urgent, text)
                        VALUES (?, ?, 'TEXT', ?, ?, ?, ?, ?) RETURNING seq""")
                .params(caseId, Timestamp.from(now), caller.phone(), who.name(), who.role(), urgent, clean)
                .query(Long.class)
                .single();
        return new Message(seq, now, "TEXT", who.name(), who.role(), true, urgent, clean);
    }

    private CaseInfo caseOf(String caseId) {
        return service.findCase(caseId)
                .orElseThrow(() -> new NotFoundException("No case with the id \"" + caseId + "\""));
    }

    private static boolean isOpen(CaseInfo c) {
        return c.status() != CaseStatus.CLOSED && c.status() != CaseStatus.CANCELLED;
    }

    // operators are always "Control room"; a crew is its driver's first name; members by their first name
    private Sender senderOf(Caller caller, CaseInfo c) {
        if (caller.isOperator()) {
            return new Sender("Control room", "CONTROL");
        }
        if (caller.role() == Role.CREW) {
            String driver = service.findUnit(caller.unitId())
                    .map((u) -> u.driverName() == null ? null : firstName(u.driverName()))
                    .orElse(null);
            return new Sender(driver == null ? "Crew of " + caller.unitId() : driver + ", driver", "CREW");
        }
        String name = service.findPatient(caller.patientId())
                .map((p) -> p.name() == null ? "Someone" : firstName(p.name()))
                .orElse("Someone");
        return new Sender(name, caller.patientId().equals(c.patientId()) ? "PATIENT" : "CIRCLE");
    }

    private static String firstName(String name) {
        return name.strip().split("\\s+")[0];
    }
}
