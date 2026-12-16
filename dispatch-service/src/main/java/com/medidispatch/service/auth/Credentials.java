package com.medidispatch.service.auth;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * The optional ways to sign in besides a phone code: a password (with a username, email or the phone) and a linked
 * Google account. Everything is keyed by phone; who the phone belongs to is still {@link PhoneDirectory}'s answer.
 * Only BCrypt hashes are stored, never a password.
 */
// ponytail: emails are not verified, so someone can claim another's address as their own sign-in name (it never links
// Google, and never opens the owner's account). Send a confirmation mail once there is a way to send mail.
@Component
public class Credentials {

    /** The shortest password accepted. */
    public static final int MIN_PASSWORD = 8;
    // BCrypt reads only the first 72 bytes; longer ones are refused rather than silently cut
    private static final int MAX_PASSWORD_BYTES = 72;
    // starts with a letter and has no @, so it can never be read as a phone or an email
    private static final Pattern USERNAME = Pattern.compile("[a-z][a-z0-9._-]{2,29}");
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");
    private static final Pattern PHONE_TYPED = Pattern.compile("\\+?[0-9 ()-]+");

    private final JdbcClient jdbc;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    // checked against when there is no such account, so an unknown name takes as long as a wrong password
    private final String dummyHash = encoder.encode("no such account");

    /** @param jdbc the database */
    public Credentials(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * What is kept for one phone.
     *
     * @param username     or null
     * @param email        or null
     * @param passwordHash or null when no password is set
     * @param googleSub    Google's id for the linked account, or null
     */
    public record Stored(String username, String email, String passwordHash, String googleSub) {}

    /**
     * @param phone the normalised number
     * @return what is kept for it, all null when nothing is
     */
    public Stored of(String phone) {
        return jdbc.sql("SELECT username, email, password_hash, google_sub FROM credentials WHERE phone = ?")
                .param(phone)
                .query((rs, n) -> new Stored(rs.getString("username"), rs.getString("email"),
                        rs.getString("password_hash"), rs.getString("google_sub")))
                .optional()
                .orElse(new Stored(null, null, null, null));
    }

    /**
     * @param identifier a username, email or phone, as typed
     * @return the phone of the account it names, if any
     */
    public Optional<String> phoneFor(String identifier) {
        String typed = identifier == null ? "" : identifier.strip().toLowerCase(Locale.ROOT);
        if (PHONE_TYPED.matcher(typed).matches()) {
            String phone = Phones.normalise(typed);
            return phone.length() == 10 ? Optional.of(phone) : Optional.empty();
        }
        String sql = typed.contains("@")
                ? "SELECT phone FROM credentials WHERE email = ?"
                : "SELECT phone FROM credentials WHERE username = ?";
        return jdbc.sql(sql).param(typed).query(String.class).optional();
    }

    /**
     * @param phone    the account's phone, or null when there is no such account
     * @param password as typed
     * @return true only for that account's password; takes about as long either way
     */
    public boolean matches(String phone, String password) {
        String hash = phone == null ? null : of(phone).passwordHash();
        String typed = password == null || tooLong(password) ? "" : password;
        boolean right = encoder.matches(typed, hash == null ? dummyHash : hash);
        return hash != null && right;
    }

    /**
     * Sets the username, email and password. For each: null leaves it as it is; "" removes the username or email.
     *
     * @param phone    the account's phone
     * @param username the new username, "" or null
     * @param email    the new email, "" or null
     * @param password the new password, or null
     * @throws IllegalArgumentException for a username, email or password that is not acceptable (400)
     * @throws org.springframework.dao.DuplicateKeyException if the username or email is someone else's
     */
    public void save(String phone, String username, String email, String password) {
        Stored before = of(phone);
        String name = changed(before.username(), username, USERNAME,
                "A username is 3 to 30 letters, digits, dots, dashes or underscores, starting with a letter");
        String mail = changed(before.email(), email, EMAIL, "That doesn't look like an email address");
        String hash = before.passwordHash();
        if (password != null) {
            if (password.length() < MIN_PASSWORD) {
                throw new IllegalArgumentException("A password needs at least " + MIN_PASSWORD + " characters");
            }
            if (tooLong(password)) {
                throw new IllegalArgumentException("That password is too long");
            }
            hash = encoder.encode(password);
        }
        jdbc.sql("""
                        INSERT INTO credentials (phone, username, email, password_hash)
                        VALUES (:phone, :username, :email, :hash)
                        ON CONFLICT (phone) DO UPDATE SET username = excluded.username, email = excluded.email,
                            password_hash = excluded.password_hash""")
                .param("phone", phone)
                .param("username", name)
                .param("email", mail)
                .param("hash", hash)
                .update();
    }

    /**
     * @param googleSub Google's id for an account
     * @return the phone it is linked to, if any
     */
    public Optional<String> phoneForGoogle(String googleSub) {
        return jdbc.sql("SELECT phone FROM credentials WHERE google_sub = ?")
                .param(googleSub).query(String.class).optional();
    }

    /**
     * Links a Google account to a phone, taking it off any other. Only call once both have been proved.
     *
     * @param phone     the phone, just proved by code
     * @param googleSub the Google account, from a checked ID token
     */
    @Transactional
    public void link(String phone, String googleSub) {
        jdbc.sql("UPDATE credentials SET google_sub = NULL WHERE google_sub = ?").param(googleSub).update();
        jdbc.sql("""
                        INSERT INTO credentials (phone, google_sub) VALUES (:phone, :sub)
                        ON CONFLICT (phone) DO UPDATE SET google_sub = excluded.google_sub""")
                .param("phone", phone)
                .param("sub", googleSub)
                .update();
    }

    private static String changed(String before, String typed, Pattern allowed, String complaint) {
        if (typed == null) {
            return before;
        }
        String value = typed.strip().toLowerCase(Locale.ROOT);
        if (value.isEmpty()) {
            return null;
        }
        if (value.length() > 254 || !allowed.matcher(value).matches()) {
            throw new IllegalArgumentException(complaint);
        }
        return value;
    }

    private static boolean tooLong(String password) {
        return password.getBytes(StandardCharsets.UTF_8).length > MAX_PASSWORD_BYTES;
    }
}
