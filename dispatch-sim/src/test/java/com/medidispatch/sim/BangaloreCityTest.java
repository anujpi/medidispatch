package com.medidispatch.sim;

import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceType;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

public class BangaloreCityTest {

    private static final LiveConfig CONFIG = LiveConfig.bangalore();

    @Test
    void everyFacilityAndPatientIsInsideTheCity() {
        BangaloreCity.Plan plan = BangaloreCity.plan(CONFIG);

        for (Facility f : plan.facilities()) {
            assertTrue(BangaloreCity.inside(f.location()), f.id());
        }
        for (Patient p : plan.patients()) {
            assertTrue(BangaloreCity.inside(p.location()), p.id());
        }
        assertEquals(CONFIG.patientCount(), plan.patients().size());
    }

    /** Ambulances belong to hospitals, nurses and doctors to clinics; each unit starts at its base, with a driver. */
    @Test
    void everyUnitStartsAtItsOwnBaseWithADriver() {
        BangaloreCity.Plan plan = BangaloreCity.plan(CONFIG);
        Map<String, Facility> byId = new HashMap<>();
        for (Facility f : plan.facilities()) {
            byId.put(f.id(), f);
        }

        for (Resource u : plan.units()) {
            Facility base = byId.get(u.baseId().orElseThrow());
            assertNotNull(base, u.id());
            assertEquals(base.location(), u.location(), u.id());
            assertTrue(u.driver().isPresent(), u.id());
            boolean ambulance = u.type() == ResourceType.AMBULANCE_ALS || u.type() == ResourceType.AMBULANCE_BLS;
            assertEquals(ambulance, base.isHospital(), u.id());
        }
        assertEquals(CONFIG.alsCount() + CONFIG.blsCount() + CONFIG.nurseCount() + CONFIG.doctorCount(),
                plan.units().size());
    }

    /** A judge can sign in as a crew: driver numbers are +91 71000 00001.. in unit order, all different. */
    @Test
    void driversSignInWithPredictableNumbers() {
        List<Resource> units = BangaloreCity.plan(CONFIG).units();
        Set<String> phones = new HashSet<>();
        for (int i = 0; i < units.size(); i++) {
            String phone = units.get(i).driver().orElseThrow().phone();
            assertEquals(String.format("+91 71000 %05d", i + 1), phone);
            assertTrue(phones.add(phone), phone);
        }
        assertEquals("+91 71000 00001", units.get(0).driver().orElseThrow().phone());
    }

    /** What the API requires: every patient has details, every facility a phone. */
    @Test
    void everythingTheApiRequiresIsThere() {
        BangaloreCity.Plan plan = BangaloreCity.plan(CONFIG);

        for (Patient p : plan.patients()) {
            assertTrue(p.details().isPresent(), p.id());
        }
        for (Facility f : plan.facilities()) {
            assertNotNull(f.phone(), f.id());
        }
    }

    @Test
    void theSameSeedGivesTheSameCity() {
        BangaloreCity.Plan a = BangaloreCity.plan(CONFIG);
        BangaloreCity.Plan b = BangaloreCity.plan(CONFIG);

        for (int i = 0; i < a.patients().size(); i++) {
            assertEquals(a.patients().get(i).location(), b.patients().get(i).location());
            assertEquals(a.patients().get(i).details(), b.patients().get(i).details());
        }
        for (int i = 0; i < a.units().size(); i++) {
            assertEquals(a.units().get(i).driver(), b.units().get(i).driver());
        }
    }

    @Test
    void everyPatientHasARecordAndCopdPatientsHaveTheLoweredTarget() {
        BangaloreCity.Plan plan = BangaloreCity.plan(CONFIG);
        int copd = 0;

        for (Patient p : plan.patients()) {
            MedicalProfiles.Assigned a = plan.medical().get(p.id());
            assertNotNull(a, p.id());
            assertEquals(a.profile().spo2TargetLowered(), p.spo2TargetLowered(), p.id());
            if (a.profile() == MedicalProfiles.Profile.COPD) {
                copd++;
            }
        }
        assertTrue(copd > 0, "the city should have some COPD patients");
    }

    /**
     * Every unit has a profile with its own connecting line; ambulances carry two people and a plate, a nurse or
     * doctor is listed as themselves; nobody on board has a phone in the profile.
     */
    @Test
    void everyUnitHasAProfileWithItsOwnLine() {
        BangaloreCity.Plan plan = BangaloreCity.plan(CONFIG);
        Set<Object> lines = new HashSet<>();

        for (Resource u : plan.units()) {
            Map<String, Object> profile = plan.profiles().get(u.id());
            assertNotNull(profile, u.id());
            assertTrue(lines.add(profile.get("connectLine")), "line used twice: " + profile.get("connectLine"));
            List<?> staff = (List<?>) profile.get("staff");
            Map<?, ?> first = (Map<?, ?>) staff.get(0);
            assertEquals(u.driver().orElseThrow().name(), first.get("name"), u.id());   // the driver on file
            for (Object person : staff) {
                assertFalse(((Map<?, ?>) person).containsKey("phone"), u.id());
            }
            if (u.type().canCarryPatient()) {
                assertEquals(2, staff.size(), u.id());
                assertTrue(((String) profile.get("vehicleNumber")).matches("KA \\d\\d [A-Z]{2} \\d{4}"), u.id());
            } else {
                assertEquals(1, staff.size(), u.id());
                assertEquals(u.type().name(), first.get("role"), u.id());                // NURSE or DOCTOR
                assertFalse(profile.containsKey("vehicleNumber"), u.id());
            }
        }
        assertEquals(UnitProfiles.line(UnitProfiles.FIRST_LINE), plan.profiles().get("als-1").get("connectLine"));
    }

    @Test
    void theSameSeedGivesTheSameProfiles() {
        assertEquals(BangaloreCity.plan(CONFIG).profiles(), BangaloreCity.plan(CONFIG).profiles());
    }
}
