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

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.concurrent.ThreadLocalRandom;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Step 3 over HTTP: a member adds readings from their meter with a photo, and how they slept; only they (and the
 * people allowed to see their file) can read them back.
 */
@SpringBootTest(properties = "medidispatch.security.codes-per-address-hour=1000")
@AutoConfigureMockMvc
@Import({TestDatabaseConfig.class, AuthTest.CatchCodes.class})
class ReadingsTest {

    private static final String ME = """
            {"name": "Asha Rao", "dateOfBirth": "1957-03-14", "sex": "FEMALE", "bloodGroup": "B+",
             "home": {"latitude": 12.93, "longitude": 77.62}, "allergies": [], "conditions": []}""";
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 1, 2, 3};

    @Autowired
    private MockMvc http;

    private record Member(String token, String id) {}

    private String newcomer() throws Exception {
        String phone = "7" + (100000000 + ThreadLocalRandom.current().nextInt(899999999));
        http.perform(post("/api/auth/code").contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\": \"" + phone + "\"}")).andExpect(status().isAccepted());
        String answer = http.perform(post("/api/auth/token").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"phone\": \"" + phone + "\", \"code\": \"" + AuthTest.CatchCodes.SENT.get(phone) + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.token");
    }

    private Member member() throws Exception {
        String answer = http.perform(post("/api/me").header("Authorization", "Bearer " + newcomer())
                        .contentType(MediaType.APPLICATION_JSON).content(ME))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Member(JsonPath.read(answer, "$.token"), JsonPath.read(answer, "$.patientId"));
    }

    private String add(Member m, String body) throws Exception {
        String answer = http.perform(post("/api/me/readings").header("Authorization", "Bearer " + m.token())
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(answer, "$.id");
    }

    @Test
    void aMemberAddsReadingsWithAPhotoAndSeesThemNewestFirst() throws Exception {
        Member m = member();
        String earlier = Instant.now().minusSeconds(3600).toString();
        add(m, "{\"kind\": \"BLOOD_PRESSURE\", \"value\": 128, \"second\": 82, \"takenAt\": \"" + earlier + "\"}");
        String sugar = add(m, "{\"kind\": \"BLOOD_SUGAR\", \"value\": 118, \"timing\": \"FASTING\"}");

        http.perform(put("/api/me/readings/" + sugar + "/photo").header("Authorization", "Bearer " + m.token())
                .contentType(MediaType.IMAGE_JPEG).content(JPEG)).andExpect(status().isNoContent());

        http.perform(get("/api/patients/" + m.id() + "/readings").header("Authorization", "Bearer " + m.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].kind").value("BLOOD_SUGAR"))
                .andExpect(jsonPath("$[0].timing").value("FASTING"))
                .andExpect(jsonPath("$[0].hasPhoto").value(true))
                .andExpect(jsonPath("$[1].second").value(82.0))
                .andExpect(jsonPath("$[1].hasPhoto").value(false));
        http.perform(get("/api/patients/" + m.id() + "/readings/" + sugar + "/photo")
                        .header("Authorization", "Bearer " + m.token()))
                .andExpect(status().isOk()).andExpect(content().bytes(JPEG));
    }

    @Test
    void impossibleValuesAndBadTimesAreRefused() throws Exception {
        Member m = member();
        for (String body : new String[]{
                "{\"kind\": \"BLOOD_SUGAR\", \"value\": 118}",
                "{\"kind\": \"OXYGEN\", \"value\": 120}",
                "{\"kind\": \"PULSE\"}",
                "{\"kind\": \"PULSE\", \"value\": 72, \"takenAt\": \"" + Instant.now().plusSeconds(3600) + "\"}",
                "{\"kind\": \"PULSE\", \"value\": 72, \"takenAt\": \"" + Instant.now().minusSeconds(8 * 86400) + "\"}"}) {
            http.perform(post("/api/me/readings").header("Authorization", "Bearer " + m.token())
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isBadRequest());
        }
    }

    @Test
    void onlyAJpegCanBeAttachedAndOnlyToYourOwnReading() throws Exception {
        Member asha = member();
        Member ravi = member();
        String pulse = add(asha, "{\"kind\": \"PULSE\", \"value\": 72}");

        http.perform(put("/api/me/readings/" + pulse + "/photo").header("Authorization", "Bearer " + asha.token())
                .contentType(MediaType.IMAGE_JPEG).content(new byte[]{'G', 'I', 'F', '8'})).andExpect(status().isBadRequest());
        http.perform(put("/api/me/readings/" + pulse + "/photo").header("Authorization", "Bearer " + ravi.token())
                .contentType(MediaType.IMAGE_JPEG).content(JPEG)).andExpect(status().isNotFound());
        http.perform(get("/api/patients/" + asha.id() + "/readings/" + pulse + "/photo")
                .header("Authorization", "Bearer " + asha.token())).andExpect(status().isNotFound());
        http.perform(get("/api/patients/" + asha.id() + "/readings").header("Authorization", "Bearer " + ravi.token()))
                .andExpect(status().isForbidden());
    }

    @Test
    void aSecondSleepAnswerForTheSameDayReplacesTheFirst() throws Exception {
        Member m = member();
        String today = LocalDate.now(ZoneOffset.UTC).toString();
        for (String body : new String[]{"{\"day\": \"" + today + "\", \"quality\": 2, \"hours\": 5}",
                "{\"day\": \"" + today + "\", \"quality\": 4, \"hours\": 7.5}"}) {
            http.perform(put("/api/me/sleep").header("Authorization", "Bearer " + m.token())
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().isNoContent());
        }
        http.perform(put("/api/me/sleep").header("Authorization", "Bearer " + m.token())
                .contentType(MediaType.APPLICATION_JSON).content("{\"day\": \"" + today + "\", \"quality\": 6, \"hours\": 7}"))
                .andExpect(status().isBadRequest());

        http.perform(get("/api/patients/" + m.id() + "/sleep").header("Authorization", "Bearer " + m.token()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].quality").value(4))
                .andExpect(jsonPath("$[0].hours").value(7.5));
    }

    @Test
    void aNewcomerCannotAddReadings() throws Exception {
        http.perform(post("/api/me/readings").header("Authorization", "Bearer " + newcomer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"kind\": \"PULSE\", \"value\": 72}"))
                .andExpect(status().isForbidden());
    }
}
