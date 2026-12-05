package com.medidispatch.service.api;

import com.jayway.jsonpath.JsonPath;
import com.medidispatch.service.auth.AuthTest;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Making an account (A1) over HTTP, the way the app does: prove a new phone, make the account with the newcomer
 * token, then use the patient token it gives back.
 */
@SpringBootTest(properties = "medidispatch.security.codes-per-address-hour=1000")
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class})
class MeTest {

    private static final String ASHA = """
            {"name": "Asha Rao", "dateOfBirth": "1957-03-14", "sex": "FEMALE", "bloodGroup": "B+",
             "home": {"latitude": 12.93, "longitude": 77.62}, "address": "12 MG Road",
             "allergies": ["Penicillin"], "conditions": ["Type 2 diabetes"],
             "insuranceProvider": "Star Health", "insurancePolicy": "P-123", "insuranceValidUntil": "2027-03-31"}""";

    @Autowired
    private MockMvc http;

    /** @return a phone no other test (or earlier run on the same database) has used */
    private static String newPhone() {
        return "7" + (100000000 + ThreadLocalRandom.current().nextInt(899999999));
    }

    private String tokenFor(String phone) throws Exception {
        http.perform(post("/api/auth/code").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\": \"" + phone + "\"}")).andExpect(status().isAccepted());
        String code = AuthTest.CatchCodes.SENT.get(phone);
        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\", \"code\": \"" + code + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.token");
    }

    private String signUp(String newcomer) throws Exception {
        String answer = http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("PATIENT"))
                .andExpect(jsonPath("$.patientId").exists())
                .andReturn().getResponse().getContentAsString();
        return answer;
    }

    @Test
    void aNewcomerMakesAnAccountAndThePatientTokenOpensTheirOwnFile() throws Exception {
        String phone = newPhone();
        String answer = signUp(tokenFor(phone));
        String token = JsonPath.read(answer, "$.token");
        String id = JsonPath.read(answer, "$.patientId");

        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Asha Rao"));
        http.perform(get("/api/patients/" + id + "/record").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bloodGroup").value("B+"))
                .andExpect(jsonPath("$.allergies[0].substance").value("Penicillin"));

        http.perform(put("/api/me/emergency-contact").header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Priya Rao\", \"phone\": \"+91 98450 22222\"}"))
                .andExpect(status().isNoContent());
        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + token))
                .andExpect(jsonPath("$.emergencyContact.name").value("Priya Rao"));

        // signing in again with the same phone now gives the patient, not a newcomer
        String again = tokenFor(phone);
        http.perform(get("/api/patients/" + id).header("Authorization", "Bearer " + again)).andExpect(status().isOk());
    }

    @Test
    void oneAccountPerPhone() throws Exception {
        String newcomer = tokenFor(newPhone());
        signUp(newcomer);

        http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isConflict());
    }

    @Test
    void aBadBodyIs400AndOnlyANewcomerCanSignUp() throws Exception {
        String newcomer = tokenFor(newPhone());
        http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA.replace("1957-03-14", "2999-01-01")))
                .andExpect(status().isBadRequest());

        String patient = JsonPath.read(signUp(newcomer), "$.token");
        http.perform(post("/api/me").header("Authorization", "Bearer " + patient)
                        .contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isForbidden());
        http.perform(post("/api/me").contentType(MediaType.APPLICATION_JSON).content(ASHA))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theBandsListShowsWhichAreApproved() throws Exception {
        http.perform(get("/api/bands").header("Authorization", "Bearer " + tokenFor(newPhone())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].approved").value(false))
                .andExpect(jsonPath("$[0].measures[0]").value("HEART_RATE"));
    }
}
