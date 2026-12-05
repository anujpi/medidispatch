package com.medidispatch.service.auth;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Logging in over HTTP, the way the web app and the simulator do: ask for a code, trade it for a token, then use the
 * token. Codes are caught by a test sender instead of the log.
 */
@SpringBootTest(properties = {"medidispatch.security.operators=+91 98450 12345",
        "medidispatch.security.codes-per-address-hour=1000"})
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class})
public class AuthTest {

    /** Keeps every code "sent", by phone, so a test can type it in. */
    @TestConfiguration
    public static class CatchCodes {
        public static final Map<String, String> SENT = new ConcurrentHashMap<>();

        @Bean
        @Primary
        OtpSender catchingSender() {
            return (phone, code) -> SENT.put(phone, code);
        }
    }

    private static final String OPERATOR = "+91 98450 12345";

    @Autowired
    private MockMvc http;

    @Autowired
    private DispatchService service;

    @Autowired
    private JwtEncoder encoder;

    @BeforeEach
    void aHospital() {
        if (service.findFacility("auth-h1").isEmpty()) {
            service.registerFacility(Facility.hospital("auth-h1", "Auth Test Hospital", new Location(10.0, 76.0), Set.of(), true)
                    .withPhone("+91 80 5555 0101"));
        }
    }

    private void askForCode(String phone) throws Exception {
        http.perform(post("/api/auth/code").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\"}"))
                .andExpect(status().isAccepted());
    }

    private String logIn(String phone, String normalised) throws Exception {
        askForCode(phone);
        String code = CatchCodes.SENT.get(normalised);
        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\", \"code\": \"" + code + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.token");
    }

    @Test
    void anOperatorLogsInWithACodeAndTheTokenOpensTheApi() throws Exception {
        String token = logIn(OPERATOR, "9845012345");

        http.perform(get("/api/facilities").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void aHospitalsTokenSaysWhichHospital() throws Exception {
        askForCode("+91 80 5555 0101");
        String code = CatchCodes.SENT.get("8055550101");

        http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"080 5555 0101\", \"code\": \"" + code + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("HOSPITAL"))
                .andExpect(jsonPath("$.facilityId").value("auth-h1"))
                .andExpect(jsonPath("$.expiresAt").exists());
    }

    @Test
    void anUnknownPhoneGetsACodeAndANewcomerTokenThatOnlyOpensSignUp() throws Exception {
        askForCode("+91 91234 00000");
        String code = CatchCodes.SENT.get("9123400000");
        assertNotNull(code);

        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"91234 00000\", \"code\": \"" + code + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("NEWCOMER"))
                .andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(answer, "$.token");

        http.perform(get("/api/bands").header("Authorization", "Bearer " + token)).andExpect(status().isOk());
        http.perform(get("/api/facilities").header("Authorization", "Bearer " + token)).andExpect(status().isForbidden());
    }

    @Test
    void aNumberWithoutTenDigitsGetsNothing() throws Exception {
        askForCode("12345");
        assertFalse(CatchCodes.SENT.containsKey("12345"));
    }

    @Test
    void aWrongCodeOrAnUnknownPhoneIs401() throws Exception {
        askForCode("+91 80 5555 0101");
        String right = CatchCodes.SENT.get("8055550101");
        String wrong = right.equals("000000") ? "111111" : "000000";

        http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"+91 80 5555 0101\", \"code\": \"" + wrong + "\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Wrong or expired code"));
        http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"+91 91234 00000\", \"code\": \"123456\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void withoutAGoodTokenTheApiIs401() throws Exception {
        http.perform(get("/api/facilities")).andExpect(status().isUnauthorized());
        http.perform(get("/api/facilities").header("Authorization", "Bearer not-a-token"))
                .andExpect(status().isUnauthorized());

        Instant past = Instant.now().minusSeconds(7200);
        String expired = encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),
                JwtClaimsSet.builder().subject("9845012345").claim("role", "OPERATOR")
                        .issuedAt(past).expiresAt(past.plusSeconds(60)).build())).getTokenValue();
        http.perform(get("/api/facilities").header("Authorization", "Bearer " + expired))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theLoginEndpointsNeedNoToken() throws Exception {
        askForCode(OPERATOR);
        assertTrue(CatchCodes.SENT.containsKey("9845012345"));
    }
}
