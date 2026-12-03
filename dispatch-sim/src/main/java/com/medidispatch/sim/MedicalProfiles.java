package com.medidispatch.sim;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Made-up but believable medical records for the simulated city's patients. Each patient gets one of five profiles
 * (what they live with, what they take, the tests they had), a blood group in roughly India's proportions, and about
 * one in five an allergy. The records are sent to the service as {@code PUT /api/patients/{id}/record}.
 * <p>
 * The COPD profile matters to the engine, not only to the screens: those patients live at an SpO2 of about 90 and
 * have a lowered oxygen target, so NEWS2 scores them on scale 2 and their normal reading is no alarm.
 */
final class MedicalProfiles {

    /**
     * What a patient lives with.
     */
    enum Profile {
        /** No long-term illness. */
        HEALTHY(98, false),
        /** High blood pressure and type 2 diabetes, the commonest pair. */
        HYPERTENSION_DIABETES(98, false),
        /** Chronic obstructive pulmonary disease, with a clinician's lowered oxygen target of 88 to 92%. */
        COPD(90, true),
        /** Heart failure after a heart attack. */
        HEART_FAILURE(97, false),
        /** Asthma, the commonest long-term illness in children. */
        ASTHMA(98, false);

        private final int usualSpo2;
        private final boolean spo2TargetLowered;

        Profile(int usualSpo2, boolean spo2TargetLowered) {
            this.usualSpo2 = usualSpo2;
            this.spo2TargetLowered = spo2TargetLowered;
        }

        /** @return the SpO2 this patient has on a normal day */
        int usualSpo2() { return usualSpo2; }

        /** @return whether a clinician lowered the oxygen target (NEWS2 SpO2 scale 2) */
        boolean spo2TargetLowered() { return spo2TargetLowered; }
    }

    /**
     * One patient's profile and the record body to send for it.
     *
     * @param profile what the patient lives with
     * @param body    the JSON body for {@code PUT /api/patients/{id}/record}
     */
    record Assigned(Profile profile, Map<String, Object> body) {}

    // blood groups with rough Indian frequencies, in percent (B+ and O+ the commonest; the negatives rare)
    private static final String[] BLOOD_GROUPS = {"B+", "O+", "A+", "AB+", "B-", "O-", "A-", "AB-"};
    private static final int[] BLOOD_WEIGHTS = {33, 31, 22, 8, 2, 2, 1, 1};

    private static final String[][] ALLERGIES = {
            {"Penicillin", "Rash"}, {"Sulfa drugs", "Hives"}, {"Aspirin", "Wheezing"}, {"Ibuprofen", "Stomach bleeding"}};

    private MedicalProfiles() {}

    /**
     * Picks a profile and builds the record for one patient.
     *
     * @param dice  the plan's randomness for records (so the same seed gives the same records)
     * @param age   the patient's age: children get only HEALTHY or ASTHMA
     * @param today the date reports are dated back from
     * @return the profile and its record body
     */
    static Assigned assign(Random dice, int age, LocalDate today) {
        Profile profile = pickProfile(dice, age);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("bloodGroup", pickBloodGroup(dice));
        body.put("spo2TargetLowered", profile.spo2TargetLowered());
        List<Map<String, Object>> allergies = new ArrayList<>();
        if (dice.nextDouble() < 0.2) {
            String[] a = ALLERGIES[dice.nextInt(ALLERGIES.length)];
            allergies.add(item("substance", a[0], "reaction", a[1]));
        }
        body.put("allergies", allergies);
        body.put("conditions", conditions(profile, today));
        body.put("medicines", medicines(profile));
        body.put("reports", reports(profile, dice, today));
        return new Assigned(profile, body);
    }

    // children: mostly healthy, some asthma; adults: about 40% healthy, then the four conditions
    private static Profile pickProfile(Random dice, int age) {
        double roll = dice.nextDouble();
        if (age < 18) {
            return roll < 0.85 ? Profile.HEALTHY : Profile.ASTHMA;
        }
        if (roll < 0.40) return Profile.HEALTHY;
        if (roll < 0.70) return Profile.HYPERTENSION_DIABETES;
        if (roll < 0.82) return Profile.HEART_FAILURE;
        if (roll < 0.92) return Profile.COPD;
        return Profile.ASTHMA;
    }

    private static String pickBloodGroup(Random dice) {
        int roll = dice.nextInt(100);
        for (int i = 0; i < BLOOD_GROUPS.length; i++) {
            roll -= BLOOD_WEIGHTS[i];
            if (roll < 0) {
                return BLOOD_GROUPS[i];
            }
        }
        return BLOOD_GROUPS[0];
    }

    private static List<Map<String, Object>> conditions(Profile profile, LocalDate today) {
        int year = today.getYear();
        List<Map<String, Object>> list = new ArrayList<>();
        switch (profile) {
            case HYPERTENSION_DIABETES -> {
                list.add(condition("High blood pressure", year - 9));
                list.add(condition("Type 2 diabetes", year - 6));
            }
            case COPD -> list.add(condition("COPD (chronic lung disease)", year - 11));
            case HEART_FAILURE -> {
                list.add(condition("Heart failure", year - 4));
                list.add(condition("Heart attack", year - 5));
            }
            case ASTHMA -> list.add(condition("Asthma", year - 3));
            default -> { }
        }
        return list;
    }

    private static List<Map<String, Object>> medicines(Profile profile) {
        List<Map<String, Object>> list = new ArrayList<>();
        switch (profile) {
            case HYPERTENSION_DIABETES -> {
                list.add(medicine("Metformin", "500 mg", "Twice a day, with meals"));
                list.add(medicine("Amlodipine", "5 mg", "Once a day, morning"));
                list.add(medicine("Atorvastatin", "10 mg", "Once a day, at night"));
            }
            case COPD -> {
                list.add(medicine("Tiotropium inhaler", "18 mcg", "Once a day"));
                list.add(medicine("Salbutamol inhaler", "100 mcg", "When breathless"));
            }
            case HEART_FAILURE -> {
                list.add(medicine("Furosemide", "40 mg", "Once a day, morning"));
                list.add(medicine("Bisoprolol", "2.5 mg", "Once a day"));
                list.add(medicine("Aspirin", "75 mg", "Once a day"));
            }
            case ASTHMA -> list.add(medicine("Budesonide inhaler", "200 mcg", "Twice a day"));
            default -> { }
        }
        return list;
    }

    // one or two recent reports that fit the profile, dated a few weeks or months back
    private static List<Map<String, Object>> reports(Profile profile, Random dice, LocalDate today) {
        List<Map<String, Object>> list = new ArrayList<>();
        LocalDate recent = today.minusDays(20 + dice.nextInt(60));
        switch (profile) {
            case HYPERTENSION_DIABETES -> {
                list.add(report("Blood tests", recent, "HbA1c 7.8%. Creatinine 1.1 mg/dL."));
                list.add(report("ECG, 12-lead", recent.minusMonths(4), "Sinus rhythm. No acute changes."));
            }
            case COPD -> {
                list.add(report("Spirometry", recent, "Severe obstruction. FEV1 38% of predicted."));
                list.add(report("Arterial blood gas", recent.minusMonths(2), "Target SpO2 88 to 92% set by the chest clinic."));
            }
            case HEART_FAILURE -> {
                list.add(report("Echocardiogram", recent, "Ejection fraction 35%."));
                list.add(report("Blood tests", recent.minusMonths(1), "Potassium 4.2. Creatinine 1.3 mg/dL."));
            }
            case ASTHMA -> list.add(report("Peak flow diary review", recent, "Well controlled on the inhaler."));
            default -> {
                if (dice.nextBoolean()) {
                    list.add(report("Health check", recent, "Normal blood tests."));
                }
            }
        }
        return list;
    }

    private static Map<String, Object> condition(String name, int sinceYear) {
        return item("name", name, "sinceYear", sinceYear);
    }

    private static Map<String, Object> medicine(String name, String dose, String howOften) {
        Map<String, Object> m = item("name", name, "dose", dose);
        m.put("howOften", howOften);
        return m;
    }

    private static Map<String, Object> report(String title, LocalDate date, String finding) {
        Map<String, Object> m = item("title", title, "date", date.toString());
        m.put("finding", finding);
        return m;
    }

    private static Map<String, Object> item(String k1, Object v1, String k2, Object v2) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put(k1, v1);
        m.put(k2, v2);
        return m;
    }
}
