package com.medidispatch.service.auth;

import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Device keys against the real table: only a hash is kept, keys differ, a key is checked and switched off.
 * (Same annotations as AccessTest, so both share one running application.)
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestDatabaseConfig.class)
class DeviceKeysTest {

    @Autowired
    private DeviceKeys keys;

    @Autowired
    private DispatchService service;

    @Autowired
    private JdbcClient jdbc;

    private String aPatient() {
        String id = "dk-" + UUID.randomUUID();
        service.registerPatient(new Patient(id, new Location(-60, 10)));
        return id;
    }

    @Test
    void onlyTheKeysHashIsStoredAndEveryKeyIsNew() {
        String patient = aPatient();

        DeviceKeys.Paired first = keys.pair(patient);
        DeviceKeys.Paired second = keys.pair(patient);

        assertTrue(first.key().startsWith("mdk_"));
        assertNotEquals(first.key(), second.key());
        List<String> stored = jdbc.sql("SELECT key_hash FROM devices WHERE patient_id = ? ORDER BY created_at, id")
                .param(patient).query(String.class).list();
        assertEquals(2, stored.size());
        for (String hash : stored) {
            assertEquals(64, hash.length());
            assertFalse(hash.contains(first.key()) || hash.contains(second.key()));
        }
        assertTrue(stored.contains(DeviceKeys.hash(first.key())));
    }

    @Test
    void aKeyWorksUntilItIsSwitchedOffOnce() {
        String patient = aPatient();
        DeviceKeys.Paired paired = keys.pair(patient);

        assertEquals(patient, keys.check(paired.key()).orElseThrow());
        assertNotNull(keys.of(patient).get(0).lastSeenAt());

        assertTrue(keys.revoke(paired.deviceId()));
        assertFalse(keys.revoke(paired.deviceId()), "already off");
        assertTrue(keys.check(paired.key()).isEmpty());
        assertNotNull(keys.of(patient).get(0).revokedAt());
    }

    @Test
    void aMadeUpKeyIsNobody() {
        assertTrue(keys.check("mdk_nothing").isEmpty());
        assertTrue(keys.check("not-even-a-key").isEmpty());
        assertTrue(keys.check(null).isEmpty());
    }
}
