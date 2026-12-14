package com.medidispatch.service;

import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.service.auth.AccessLog;
import com.medidispatch.service.auth.Caller;
import com.medidispatch.service.auth.Phones;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * My people (step 4): members connect to the people who look out for them. Access here is by relationship, not by
 * role: what one member may see of another depends on a connection and on what the other chose to share.
 * <p>
 * An invite goes to a phone number, which may not have an account yet; it waits (14 days) until that number signs
 * in. Accepting makes the connection: one {@code shares} row per direction, each with its owner's choices (location,
 * medical record, insurance). Vitals, a call for help and the phone number are always shared inside a connection.
 * <p>
 * A person's file is cut to what they share here, on the server, so the app never receives what it may not show.
 * Members of a circle never get the patient file itself ({@code /api/patients/{id}} stays closed to them).
 */
@Service
public class Circle {

    /** the most people one member can be connected to */
    public static final int MAX_PEOPLE = 20;
    /** the most invites one member can send in a day */
    public static final int INVITES_PER_DAY = 10;
    /** how long an invite waits to be accepted */
    static final Duration INVITE_LIFE = Duration.ofDays(14);

    private final JdbcClient jdbc;
    private final DispatchService service;
    private final SelfReadings readings;
    private final AccessLog log;
    private final Clock clock;

    /**
     * @param jdbc     the database
     * @param service  the patients, their help and their band readings
     * @param readings their typed readings
     * @param log      every look at someone else's file is logged
     * @param clock    what "now" is
     */
    public Circle(JdbcClient jdbc, DispatchService service, SelfReadings readings, AccessLog log, Clock clock) {
        this.jdbc = jdbc;
        this.service = service;
        this.readings = readings;
        this.log = log;
        this.clock = clock;
    }

    /**
     * What one member lets another see, beyond vitals, help and their phone.
     *
     * @param location  where they are (home, or where help was sent)
     * @param record    the medical record
     * @param insurance the insurer and the end of the policy number
     */
    public record Sharing(boolean location, boolean record, boolean insurance) {}

    /**
     * An invite waiting for an answer.
     *
     * @param id       the invite
     * @param fromId   who sent it
     * @param fromName their name
     * @param phone    the number it was sent to (10 digits)
     * @param at       when it was sent
     */
    public record Invite(String id, String fromId, String fromName, String phone, Instant at) {}

    /**
     * @param sent     the member's own invites still waiting
     * @param received invites to the member's number
     */
    public record Invites(List<Invite> sent, List<Invite> received) {}

    /**
     * Where someone is, as far as we know: home, or where help was sent while a call for help is open.
     *
     * @param latitude  degrees
     * @param longitude degrees
     * @param at        when help was asked for; null for home
     * @param help      this is where help was sent
     */
    public record Place(double latitude, double longitude, Instant at, boolean help) {}

    /**
     * @param provider     the insurer
     * @param policyEnding the last 4 characters of the policy number, or null
     * @param validUntil   or null
     */
    public record Insurance(String provider, String policyEnding, LocalDate validUntil) {}

    /**
     * One person as a member of their circle sees them. Anything they don't share is null.
     *
     * @param patientId the person
     * @param name      their name
     * @param phone     their phone, to call them
     * @param theyShare what they share with the viewer
     * @param youShare  what the viewer shares with them
     * @param help      their open call for help (or case), or null; without positions unless they asked for help
     *                  or share their location
     * @param alarm     tell the viewer loudly: they asked for help, or their readings need an ambulance
     * @param band      their latest band reading in the last hour, or null
     * @param typed     their latest typed reading in the last 7 days, or null
     * @param place     where they are, if they share it or have asked for help; else null
     * @param record    their medical record, if shared (only on the person screen)
     * @param insurance their insurance, if shared (only on the person screen)
     */
    public record Person(String patientId, String name, String phone, Sharing theyShare, Sharing youShare,
                         HelpInfo help, boolean alarm, VitalsReading band, SelfReadings.ReadingInfo typed, Place place,
                         MedicalRecord record, Insurance insurance) {}

    /**
     * Invites a phone number into the member's circle.
     *
     * @param fromId  who invites
     * @param phone   their number, as typed
     * @param sharing what the inviter will share with them
     * @return the invite
     * @throws IllegalArgumentException for a number without 10 digits, or the member's own (400)
     * @throws IllegalStateException    if already connected or invited, or a limit is reached (409)
     */
    public Invite invite(String fromId, String phone, Sharing sharing) {
        String number = Phones.normalise(phone == null ? "" : phone);
        if (number.length() != 10) {
            throw new IllegalArgumentException("Enter a 10-digit phone number");
        }
        if (number.equals(phoneOf(fromId))) {
            throw new IllegalArgumentException("That's your own number");
        }
        Optional<PatientInfo> them = service.findPatientByPhone(number);
        if (them.isPresent() && sharing(fromId, them.get().id()).isPresent()) {
            throw new IllegalStateException("You're already connected");
        }
        Instant now = clock.instant();
        if (count("SELECT count(*) FROM invites WHERE from_patient = ? AND phone = ? AND status = 'PENDING' AND created_at > ?",
                fromId, number, at(now.minus(INVITE_LIFE))) > 0) {
            throw new IllegalStateException("You've already invited this number");
        }
        if (count("SELECT count(*) FROM invites WHERE from_patient = ? AND created_at > ?",
                fromId, at(now.minus(Duration.ofDays(1)))) >= INVITES_PER_DAY) {
            throw new IllegalStateException("You can send " + INVITES_PER_DAY + " invites a day. Try again tomorrow.");
        }
        if (peopleCount(fromId) >= MAX_PEOPLE) {
            throw new IllegalStateException("You can have up to " + MAX_PEOPLE + " people");
        }
        String id = "i-" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        jdbc.sql("""
                        INSERT INTO invites (id, from_patient, phone, location, record, insurance, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)""")
                .params(id, fromId, number, sharing.location(), sharing.record(), sharing.insurance(), at(now))
                .update();
        return new Invite(id, fromId, nameOf(fromId), number, now);
    }

    /**
     * @param patientId the member
     * @param phone     their number, for invites sent to it
     * @return the invites still waiting, sent and received, newest first
     */
    public Invites invites(String patientId, String phone) {
        OffsetDateTime fresh = at(clock.instant().minus(INVITE_LIFE));
        String select = """
                SELECT i.id, i.from_patient, p.name, i.phone, i.created_at FROM invites i
                JOIN patients p ON p.id = i.from_patient
                WHERE %s AND i.status = 'PENDING' AND i.created_at > ? ORDER BY i.created_at DESC""";
        List<Invite> sent = jdbc.sql(select.formatted("i.from_patient = ?"))
                .params(patientId, fresh).query((rs, n) -> invite(rs)).list();
        List<Invite> received = jdbc.sql(select.formatted("i.phone = ?"))
                .params(Phones.normalise(phone), fresh).query((rs, n) -> invite(rs)).list();
        return new Invites(sent, received);
    }

    /**
     * Accepts an invite to the member's number: both are connected, each sharing what they chose.
     *
     * @param patientId the member accepting
     * @param phone     their number (the invite must be to it)
     * @param inviteId  the invite
     * @param back      what they share in return
     * @throws NotFoundException     if there is no such waiting invite to their number
     * @throws IllegalStateException if either already has the most people
     */
    @Transactional
    public void accept(String patientId, String phone, String inviteId, Sharing back) {
        record Pending(String from, Sharing sharing) {}
        Pending p = jdbc.sql("""
                        SELECT from_patient, location, record, insurance FROM invites
                        WHERE id = ? AND phone = ? AND status = 'PENDING' AND created_at > ? FOR UPDATE""")
                .params(inviteId, Phones.normalise(phone), at(clock.instant().minus(INVITE_LIFE)))
                .query((rs, n) -> new Pending(rs.getString("from_patient"),
                        new Sharing(rs.getBoolean("location"), rs.getBoolean("record"), rs.getBoolean("insurance"))))
                .optional().orElseThrow(() -> new NotFoundException("Invite " + inviteId + " not found"));
        if (p.from().equals(patientId)) {
            throw new IllegalArgumentException("You can't accept your own invite");
        }
        if (peopleCount(patientId) >= MAX_PEOPLE || peopleCount(p.from()) >= MAX_PEOPLE) {
            throw new IllegalStateException("One of you already has " + MAX_PEOPLE + " people");
        }
        jdbc.sql("UPDATE invites SET status = 'ACCEPTED' WHERE id = ?").params(inviteId).update();
        share(p.from(), patientId, p.sharing());
        share(patientId, p.from(), back);
    }

    /**
     * Declines an invite to the member's number, or withdraws one they sent.
     *
     * @throws NotFoundException if there is no such waiting invite of theirs
     */
    public void decline(String patientId, String phone, String inviteId) {
        int changed = jdbc.sql("""
                        UPDATE invites SET status = 'DECLINED'
                        WHERE id = ? AND status = 'PENDING' AND (phone = ? OR from_patient = ?)""")
                .params(inviteId, Phones.normalise(phone), patientId).update();
        if (changed == 0) {
            throw new NotFoundException("Invite " + inviteId + " not found");
        }
    }

    /**
     * @param patientId the member
     * @return everyone connected to them, without records or insurance (those are for the person screen)
     */
    public List<Person> people(String patientId) {
        List<String> ids = jdbc.sql("SELECT from_patient FROM shares WHERE to_patient = ? ORDER BY since")
                .params(patientId).query(String.class).list();
        List<Person> out = new ArrayList<>();
        for (String id : ids) {
            out.add(build(patientId, id, false));
        }
        return out;
    }

    /**
     * One person, cut to what they share with the caller. The look is logged.
     *
     * @param caller the member looking
     * @param them   the person
     * @return what the caller may see of them
     * @throws NotFoundException if they are not connected (404, so a stranger learns nothing)
     */
    public Person person(Caller caller, String them) {
        if (sharing(them, caller.patientId()).isEmpty()) {
            throw new NotFoundException("Person " + them + " not found");
        }
        log.record(caller, them, "circle: person", true);
        return build(caller.patientId(), them, true);
    }

    /**
     * Changes what the member shares with one person.
     *
     * @throws NotFoundException if they are not connected
     */
    public void setSharing(String patientId, String them, Sharing sharing) {
        int changed = jdbc.sql("""
                        UPDATE shares SET location = ?, record = ?, insurance = ? WHERE from_patient = ? AND to_patient = ?""")
                .params(sharing.location(), sharing.record(), sharing.insurance(), patientId, them).update();
        if (changed == 0) {
            throw new NotFoundException("Person " + them + " not found");
        }
    }

    /**
     * Ends the connection, for both.
     *
     * @throws NotFoundException if they are not connected
     */
    public void remove(String patientId, String them) {
        int gone = jdbc.sql("""
                        DELETE FROM shares WHERE (from_patient = ? AND to_patient = ?) OR (from_patient = ? AND to_patient = ?)""")
                .params(patientId, them, them, patientId).update();
        if (gone == 0) {
            throw new NotFoundException("Person " + them + " not found");
        }
    }

    private Person build(String me, String them, boolean full) {
        Sharing theyShare = sharing(them, me).orElseThrow();
        Sharing youShare = sharing(me, them).orElse(new Sharing(false, false, false));
        PatientInfo p = service.findPatient(them).orElseThrow();
        HelpInfo help = service.helpFor(them).orElse(null);
        List<VitalsReading> band = service.vitalsOf(them, 1);
        List<SelfReadings.ReadingInfo> typed = readings.of(them, 7);
        boolean asked = help != null && help.askedForHelp();
        boolean alarm = help != null && needsFamily(help);
        if (help != null && !asked && !theyShare.location()) {
            // a band raised it and they never chose to share where they are: no positions leave the server
            help = help.withoutPositions();
        }
        Place place = null;
        if (asked || alarm && theyShare.location()) {
            place = new Place(help.patientLatitude(), help.patientLongitude(), help.at(), true);
        } else if (theyShare.location()) {
            place = new Place(p.latitude(), p.longitude(), null, false);
        }
        return new Person(them, p.name(), phoneOf(them), theyShare, youShare, help, alarm,
                band.isEmpty() ? null : band.get(band.size() - 1), typed.isEmpty() ? null : typed.get(0), place,
                full && theyShare.record() ? service.recordOf(them) : null,
                full && theyShare.insurance() ? insurance(them) : null);
    }

    // A call for help, or an ambulance on the case (or one needed and still being found). A case that is only
    // watched, one that needs no unit, and a nurse's visit stay quiet.
    private static boolean needsFamily(HelpInfo help) {
        if (help.askedForHelp()) {
            return true;
        }
        if (help.unitType() != null) {
            return help.unitType().canCarryPatient();
        }
        boolean open = help.status() != CaseStatus.MONITORING && help.status() != CaseStatus.STABILISED;
        return open && (help.band() == RiskBand.HIGH || help.band() == RiskBand.CRITICAL);
    }

    private Insurance insurance(String id) {
        return jdbc.sql("SELECT insurance_provider, insurance_policy, insurance_valid_until FROM patients WHERE id = ?")
                .params(id)
                .query((rs, n) -> {
                    String provider = rs.getString("insurance_provider");
                    String policy = rs.getString("insurance_policy");
                    return provider == null ? null : new Insurance(provider,
                            policy == null ? null : policy.substring(Math.max(0, policy.length() - 4)),
                            rs.getObject("insurance_valid_until", LocalDate.class));
                })
                .optional().orElse(null);
    }

    private Optional<Sharing> sharing(String from, String to) {
        return jdbc.sql("SELECT location, record, insurance FROM shares WHERE from_patient = ? AND to_patient = ?")
                .params(from, to)
                .query((rs, n) -> new Sharing(rs.getBoolean("location"), rs.getBoolean("record"), rs.getBoolean("insurance")))
                .optional();
    }

    private void share(String from, String to, Sharing s) {
        jdbc.sql("""
                        INSERT INTO shares (from_patient, to_patient, location, record, insurance, since)
                        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (from_patient, to_patient) DO NOTHING""")
                .params(from, to, s.location(), s.record(), s.insurance(), at(clock.instant())).update();
    }

    private int peopleCount(String id) {
        return count("SELECT count(*) FROM shares WHERE from_patient = ?", id);
    }

    private int count(String sql, Object... params) {
        return jdbc.sql(sql).params(params).query(Integer.class).single();
    }

    private String phoneOf(String id) {
        return jdbc.sql("SELECT phone FROM patients WHERE id = ?").params(id).query(String.class).optional().orElse(null);
    }

    private String nameOf(String id) {
        return jdbc.sql("SELECT name FROM patients WHERE id = ?").params(id).query(String.class).optional().orElse(null);
    }

    private static Invite invite(ResultSet rs) throws SQLException {
        return new Invite(rs.getString("id"), rs.getString("from_patient"), rs.getString("name"), rs.getString("phone"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant());
    }

    private static OffsetDateTime at(Instant i) {
        return OffsetDateTime.ofInstant(i, ZoneOffset.UTC);
    }
}
