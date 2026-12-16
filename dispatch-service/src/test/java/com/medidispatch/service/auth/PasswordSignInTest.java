package com.medidispatch.service.auth;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ThreadLocalRandom;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Password and Google sign-in over HTTP. Google is never called: "Google's" ID tokens are signed here with a key made
 * for the test, and checked by the same claim validator the service uses.
 */
@SpringBootTest(properties = {"medidispatch.security.operators=+91 98450 12345",
        "medidispatch.security.codes-per-address-hour=1000",
        "medidispatch.security.password-tries-per-address-hour=1000",
        "medidispatch.security.password-tries-per-account-hour=6"})
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class, PasswordSignInTest.FakeGoogle.class})
class PasswordSignInTest {

    private static final String CLIENT = "test-client";
    private static final RSAKey KEY = newKey();

    private static RSAKey newKey() {
        try {
            return new RSAKeyGenerator(2048).generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @TestConfiguration
    static class FakeGoogle {
        @Bean
        @Primary
        GoogleSignIn testGoogle() throws Exception {
            NimbusJwtDecoder decoder = NimbusJwtDecoder.withPublicKey(KEY.toRSAPublicKey()).build();
            decoder.setJwtValidator(GoogleSignIn.validator(CLIENT));
            return new GoogleSignIn(CLIENT, decoder);
        }
    }

    @Autowired
    private MockMvc http;

    private static String idToken(String sub, String issuer, String audience, Instant expires, boolean verified) {
        NimbusJwtEncoder google = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(KEY)));
        JwtClaimsSet claims = JwtClaimsSet.builder().issuer(issuer).subject(sub).audience(List.of(audience))
                .issuedAt(expires.minusSeconds(3600)).expiresAt(expires).claim("email_verified", verified).build();
        return google.encode(JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims))
                .getTokenValue();
    }

    private static String idToken(String sub) {
        return idToken(sub, "https://accounts.google.com", CLIENT, Instant.now().plusSeconds(600), true);
    }

    private static String newPhone() {
        return "7" + (100_000_000 + ThreadLocalRandom.current().nextInt(900_000_000));
    }

    private ResultActions send(String path, String body) throws Exception {
        return http.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private static String answer(ResultActions result) throws Exception {
        return result.andReturn().getResponse().getContentAsString();
    }

    private String codeSignIn(String phone, String extra) throws Exception {
        send("/api/auth/code", "{\"phone\": \"" + phone + "\"}").andExpect(status().isAccepted());
        return answer(send("/api/auth/token", "{\"phone\": \"" + phone + "\", \"code\": \""
                + AuthTest.CatchCodes.SENT.get(phone) + "\"" + extra + "}").andExpect(status().isOk()));
    }

    // a new member, the whole way: code, then "About you"
    private String newMember(String phone, boolean remember) throws Exception {
        String newcomer = codeSignIn(phone, ", \"remember\": " + remember);
        return answer(http.perform(post("/api/me").header("Authorization", bearer(newcomer))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Asha Rao", "dateOfBirth": "1958-03-01", "sex": "FEMALE",
                                 "home": {"latitude": 12.9, "longitude": 77.6}}"""))
                .andExpect(status().isCreated()));
    }

    private static String bearer(String tokenAnswer) {
        return "Bearer " + JsonPath.<String>read(tokenAnswer, "$.token");
    }

    private ResultActions change(String session, String body) throws Exception {
        return http.perform(put("/api/me/sign-in").header("Authorization", bearer(session))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions passwordSignIn(String identifier, String password) throws Exception {
        return send("/api/auth/password",
                "{\"identifier\": \"" + identifier + "\", \"password\": \"" + password + "\"}");
    }

    private static long days(String tokenAnswer) {
        return Duration.between(Instant.now(), Instant.parse(JsonPath.read(tokenAnswer, "$.expiresAt"))).toDays();
    }

    @Test
    void aPasswordWorksWithTheUsernameTheEmailAndThePhone() throws Exception {
        String phone = newPhone();
        String member = newMember(phone, false);
        String name = "asha" + phone;

        change(member, "{\"username\": \"" + name + "\", \"email\": \"" + name + "@example.com\", "
                + "\"password\": \"correct horse\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasPassword").value(true));

        for (String identifier : List.of(name.toUpperCase(), name + "@example.com", "+91 " + phone)) {
            passwordSignIn(identifier, "correct horse")
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.role").value("PATIENT"))
                    .andExpect(jsonPath("$.remember").value(false));
        }
    }

    @Test
    void anUnknownAccountAndAWrongPasswordLookTheSameAndGuessingIsStopped() throws Exception {
        String phone = newPhone();
        change(newMember(phone, false), "{\"password\": \"correct horse\"}").andExpect(status().isOk());
        String unknown = "nobody" + phone;

        for (int i = 0; i < 6; i++) {
            passwordSignIn(phone, "wrong password").andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value("Wrong sign-in details"));
            passwordSignIn(unknown, "wrong password").andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.detail").value("Wrong sign-in details"));
        }
        passwordSignIn(phone, "correct horse").andExpect(status().isTooManyRequests());
        passwordSignIn(unknown, "wrong password").andExpect(status().isTooManyRequests());
    }

    @Test
    void changingAPasswordNeedsTheOldOneUnlessACodeWasJustUsed() throws Exception {
        String phone = newPhone();
        String fromCode = newMember(phone, false);
        change(fromCode, "{\"password\": \"correct horse\"}").andExpect(status().isOk());
        String fromPassword = answer(passwordSignIn(phone, "correct horse"));

        change(fromPassword, "{\"password\": \"battery staple\"}").andExpect(status().isForbidden());
        change(fromPassword, "{\"password\": \"battery staple\", \"currentPassword\": \"correct horse\"}")
                .andExpect(status().isOk());
        // forgot it: a session that just came from a code may set a new one without it
        change(fromCode, "{\"password\": \"third password\"}").andExpect(status().isOk());
    }

    @Test
    void badValuesAndTakenNamesAreRefused() throws Exception {
        String first = newPhone();
        String name = "taken" + first;
        change(newMember(first, false), "{\"username\": \"" + name + "\"}").andExpect(status().isOk());
        String member = newMember(newPhone(), false);

        change(member, "{\"password\": \"short\"}").andExpect(status().isBadRequest());
        change(member, "{\"username\": \"9845012345\"}").andExpect(status().isBadRequest());
        change(member, "{\"email\": \"not-an-email\"}").andExpect(status().isBadRequest());
        change(member, "{\"username\": \"" + name + "\"}").andExpect(status().isConflict());
    }

    @Test
    void keepMeSignedInLastsThirtyDaysForPatientsOnly() throws Exception {
        String member = newMember(newPhone(), true);
        assertTrue(JsonPath.<Boolean>read(member, "$.remember"));
        assertTrue(days(member) >= 29);

        String operator = codeSignIn("9845012345", ", \"remember\": true");
        assertFalse(JsonPath.<Boolean>read(operator, "$.remember"));
        assertEquals(0, days(operator));
    }

    @Test
    void aGoogleAccountIsLinkedByACodeAndThenSignsIn() throws Exception {
        String phone = newPhone();
        String sub = "google-" + phone;
        String request = "{\"credential\": \"" + idToken(sub) + "\"}";

        send("/api/auth/google", request).andExpect(status().isConflict());
        codeSignIn(phone, ", \"google\": \"" + idToken(sub) + "\"");

        send("/api/auth/google", request)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("NEWCOMER"));
    }

    @Test
    void aGoogleTokenThatIsNotForUsIsRefused() throws Exception {
        Instant later = Instant.now().plusSeconds(600);
        String google = "https://accounts.google.com";
        List<String> bad = List.of(
                idToken("s", "https://evil.example", CLIENT, later, true),
                idToken("s", google, "someone-elses-app", later, true),
                idToken("s", google, CLIENT, Instant.now().minusSeconds(600), true),
                idToken("s", google, CLIENT, later, false),
                "not-a-token");
        for (String token : bad) {
            send("/api/auth/google", "{\"credential\": \"" + token + "\"}").andExpect(status().isUnauthorized());
        }
        http.perform(get("/api/auth/config")).andExpect(jsonPath("$.googleClientId").value(CLIENT));
    }
}
