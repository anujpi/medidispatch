package com.medidispatch.sim;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The simulated medical records: repeatable, believable, and shaped like the service's record.
 */
class MedicalProfilesTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 3);
    private static final Set<String> BLOOD_GROUPS = Set.of("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-");

    @Test
    void theSameSeedGivesTheSameRecords() {
        Random a = new Random(42);
        Random b = new Random(42);
        for (int i = 0; i < 50; i++) {
            assertEquals(MedicalProfiles.assign(a, 60, TODAY), MedicalProfiles.assign(b, 60, TODAY));
        }
    }

    @Test
    void childrenAreHealthyOrHaveAsthma() {
        Random dice = new Random(1);
        for (int i = 0; i < 200; i++) {
            MedicalProfiles.Profile p = MedicalProfiles.assign(dice, 9, TODAY).profile();
            assertTrue(p == MedicalProfiles.Profile.HEALTHY || p == MedicalProfiles.Profile.ASTHMA, p.toString());
        }
    }

    @Test
    void adultsGetEveryProfileAndAboutOneInFiveAnAllergy() {
        Random dice = new Random(2);
        Set<MedicalProfiles.Profile> seen = EnumSet.noneOf(MedicalProfiles.Profile.class);
        int withAllergy = 0;
        for (int i = 0; i < 1000; i++) {
            MedicalProfiles.Assigned a = MedicalProfiles.assign(dice, 60, TODAY);
            seen.add(a.profile());
            if (!((List<?>) a.body().get("allergies")).isEmpty()) {
                withAllergy++;
            }
            assertTrue(BLOOD_GROUPS.contains((String) a.body().get("bloodGroup")));
        }
        assertEquals(EnumSet.allOf(MedicalProfiles.Profile.class), seen);
        assertTrue(withAllergy > 150 && withAllergy < 250, "allergies: " + withAllergy);
    }

    @Test
    void aCopdPatientLivesAt90WithALoweredOxygenTarget() {
        MedicalProfiles.Assigned copd = firstWith(MedicalProfiles.Profile.COPD);

        assertEquals(90, copd.profile().usualSpo2());
        assertEquals(true, copd.body().get("spo2TargetLowered"));
        assertEquals("COPD (chronic lung disease)", conditionNames(copd).get(0));
        assertEquals(98, MedicalProfiles.Profile.HEALTHY.usualSpo2());
        assertFalse(MedicalProfiles.Profile.HEALTHY.spo2TargetLowered());
    }

    @Test
    void theRecordHasTheServicesShapeAndReportsAreInThePast() {
        MedicalProfiles.Assigned a = firstWith(MedicalProfiles.Profile.HYPERTENSION_DIABETES);

        assertEquals(Set.of("bloodGroup", "spo2TargetLowered", "allergies", "conditions", "medicines", "reports"),
                a.body().keySet());
        assertEquals(List.of("High blood pressure", "Type 2 diabetes"), conditionNames(a));
        for (Object r : (List<?>) a.body().get("reports")) {
            LocalDate date = LocalDate.parse((String) ((Map<?, ?>) r).get("date"));
            assertTrue(date.isBefore(TODAY), date.toString());
        }
    }

    // ---- helpers ----

    private static MedicalProfiles.Assigned firstWith(MedicalProfiles.Profile wanted) {
        Random dice = new Random(3);
        for (int i = 0; i < 1000; i++) {
            MedicalProfiles.Assigned a = MedicalProfiles.assign(dice, 70, TODAY);
            if (a.profile() == wanted) {
                return a;
            }
        }
        throw new AssertionError("no " + wanted + " in 1000 tries");
    }

    private static List<String> conditionNames(MedicalProfiles.Assigned a) {
        List<?> conditions = (List<?>) a.body().get("conditions");
        return conditions.stream().map((Object c) -> (String) ((Map<?, ?>) c).get("name")).toList();
    }
}
