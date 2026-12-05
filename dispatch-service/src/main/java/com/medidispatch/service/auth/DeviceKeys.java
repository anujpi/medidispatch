package com.medidispatch.service.auth;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Keys for patients' wearables (table devices, V7). A watch cannot type an SMS code, so when it is paired with a
 * patient it gets a long random key, shown once; it sends that key with every reading
 * ({@code Authorization: Device mdk_...}).
 *
 * <p>Only the key's SHA-256 is stored, so a copy of the database does not give anyone working keys. A fast hash is
 * enough here: the key is 256 random bits, nothing to guess. (Slow hashes such as BCrypt are for passwords people
 * choose.) A lost watch is switched off with {@link #revoke}; its key stops working at once.
 */
@Component
public class DeviceKeys {

    /** Every key starts with this, so a key is recognisable in a config file or a leak scan. */
    static final String PREFIX = "mdk_";

    private final JdbcClient jdbc;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    /**
     * @param jdbc  the database
     * @param clock the shared clock
     */
    public DeviceKeys(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * Pairs a new device with the patient.
     *
     * @param patientId the patient (must exist: a foreign key)
     * @return the device's id and its key; the key is never available again
     */
    public Paired pair(String patientId) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        String key = PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String id = "dev-" + UUID.randomUUID();
        jdbc.sql("INSERT INTO devices (id, patient_id, key_hash, created_at) VALUES (?, ?, ?, ?)")
                .params(id, patientId, hash(key), Timestamp.from(clock.instant()))
                .update();
        return new Paired(id, patientId, key);
    }

    /**
     * Checks a key, and notes that its device was seen.
     *
     * @param key the key as sent
     * @return the patient the device belongs to; empty for an unknown or switched-off key
     */
    public Optional<String> check(String key) {
        if (key == null || !key.startsWith(PREFIX)) {
            return Optional.empty();
        }
        String hash = hash(key);
        Optional<String> patient = jdbc.sql("SELECT patient_id FROM devices WHERE key_hash = ? AND revoked_at IS NULL")
                .param(hash)
                .query(String.class)
                .optional();
        if (patient.isPresent()) {
            // ponytail: one UPDATE per reading (a few a second for the whole city); batch it if devices ever flood
            jdbc.sql("UPDATE devices SET last_seen_at = ? WHERE key_hash = ?")
                    .params(Timestamp.from(clock.instant()), hash)
                    .update();
        }
        return patient;
    }

    /**
     * Switches a device off (a lost or replaced watch).
     *
     * @param deviceId the device
     * @return true if it was on and is now off; false if there is no such device or it was already off
     */
    public boolean revoke(String deviceId) {
        return jdbc.sql("UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
                .params(Timestamp.from(clock.instant()), deviceId)
                .update() == 1;
    }

    /**
     * @param patientId the patient
     * @return their devices, oldest first, without keys
     */
    public List<Device> of(String patientId) {
        return jdbc.sql("SELECT id, created_at, last_seen_at, revoked_at FROM devices WHERE patient_id = ? ORDER BY created_at, id")
                .param(patientId)
                .query((rs, n) -> new Device(rs.getString("id"), patientId, rs.getTimestamp("created_at").toInstant(),
                        instantOrNull(rs.getTimestamp("last_seen_at")), instantOrNull(rs.getTimestamp("revoked_at"))))
                .list();
    }

    /** @return the key's SHA-256, as 64 hex characters (what the table stores) */
    static String hash(String key) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("Every Java has SHA-256", e);
        }
    }

    private static Instant instantOrNull(Timestamp t) {
        return t == null ? null : t.toInstant();
    }

    /**
     * A device just paired.
     *
     * @param deviceId  its id, to switch it off later
     * @param patientId whose it is
     * @param key       its key: shown this once, never stored
     */
    public record Paired(String deviceId, String patientId, String key) {
    }

    /**
     * A paired device, without its key.
     *
     * @param id         its id
     * @param patientId  whose it is
     * @param createdAt  when it was paired
     * @param lastSeenAt its last accepted reading, or null
     * @param revokedAt  when it was switched off, or null while on
     */
    public record Device(String id, String patientId, Instant createdAt, Instant lastSeenAt, Instant revokedAt) {
    }
}
