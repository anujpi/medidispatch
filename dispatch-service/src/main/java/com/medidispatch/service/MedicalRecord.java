package com.medidispatch.service;

import java.time.LocalDate;
import java.time.Year;
import java.util.List;
import java.util.Set;

/**
 * A patient's medical record: what the crew and the hospital must know before they treat them. Sent and received
 * whole ({@code GET} and {@code PUT /api/patients/{id}/record}); every check runs when one is made, so a broken body
 * is a 400 before anything is stored.
 *
 * @param bloodGroup        A+, A-, B+, B-, AB+, AB-, O+ or O-; null if not known
 * @param spo2TargetLowered a clinician prescribed an oxygen target of 88 to 92% (NEWS2 then scores on SpO2 scale 2)
 * @param allergies         what the patient must not be given; never null (missing means none)
 * @param conditions        long-term illnesses
 * @param medicines         what they take regularly
 * @param reports           past tests and letters, newest first by convention (text only; files come later)
 */
public record MedicalRecord(String bloodGroup, boolean spo2TargetLowered, List<Allergy> allergies,
                            List<Condition> conditions, List<Medicine> medicines, List<Report> reports) {

    /** The blood groups accepted, as written on a lab report. */
    public static final Set<String> BLOOD_GROUPS = Set.of("A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-");
    /** The most items in any one list. */
    public static final int MAX_ITEMS = 50;
    /** The longest text in any field. */
    public static final int MAX_TEXT = 200;

    /**
     * Validates the record; a missing list becomes an empty one.
     *
     * @throws IllegalArgumentException for an unknown blood group, a list with more than {@link #MAX_ITEMS} items or
     *                                  an empty item, or an invalid item (see each item's checks)
     */
    public MedicalRecord {
        if (bloodGroup != null && !BLOOD_GROUPS.contains(bloodGroup)) {
            throw new IllegalArgumentException("bloodGroup must be one of A+, A-, B+, B-, AB+, AB-, O+, O-, got "
                    + bloodGroup);
        }
        allergies = listOf(allergies, "allergies");
        conditions = listOf(conditions, "conditions");
        medicines = listOf(medicines, "medicines");
        reports = listOf(reports, "reports");
    }

    /** @return a record with nothing in it: what a patient has before anyone fills it in */
    public static MedicalRecord empty() {
        return new MedicalRecord(null, false, List.of(), List.of(), List.of(), List.of());
    }

    /**
     * Something the patient must not be given.
     *
     * @param substance what, for example "Penicillin"; required
     * @param reaction  what happened, for example "Rash"; optional
     */
    public record Allergy(String substance, String reaction) {
        /** @throws IllegalArgumentException if the substance is missing or a text is too long */
        public Allergy {
            text(substance, "substance", true);
            text(reaction, "reaction", false);
        }
    }

    /**
     * A long-term illness.
     *
     * @param name      for example "Type 2 diabetes"; required
     * @param sinceYear the year it was found, 1900 to this year; optional
     */
    public record Condition(String name, Integer sinceYear) {
        /** @throws IllegalArgumentException if the name is missing or too long, or the year is out of range */
        public Condition {
            text(name, "name", true);
            if (sinceYear != null && (sinceYear < 1900 || sinceYear > Year.now().getValue())) {
                throw new IllegalArgumentException("sinceYear must be 1900 to this year, got " + sinceYear);
            }
        }
    }

    /**
     * A medicine taken regularly.
     *
     * @param name     for example "Metformin"; required
     * @param dose     for example "500 mg"; optional
     * @param howOften for example "Twice a day"; optional
     */
    public record Medicine(String name, String dose, String howOften) {
        /** @throws IllegalArgumentException if the name is missing or a text is too long */
        public Medicine {
            text(name, "name", true);
            text(dose, "dose", false);
            text(howOften, "howOften", false);
        }
    }

    /**
     * A past test or letter, as its short summary.
     *
     * @param title   for example "ECG, 12-lead"; required
     * @param date    when it was done; required
     * @param finding the result in a line; optional
     */
    public record Report(String title, LocalDate date, String finding) {
        /** @throws IllegalArgumentException if the title or date is missing, or a text is too long */
        public Report {
            text(title, "title", true);
            if (date == null) {
                throw new IllegalArgumentException("date is required");
            }
            text(finding, "finding", false);
        }
    }

    // null -> empty; too many or a null item refused; an unmodifiable copy kept
    private static <T> List<T> listOf(List<T> items, String name) {
        if (items == null) {
            return List.of();
        }
        if (items.size() > MAX_ITEMS) {
            throw new IllegalArgumentException(name + " has more than " + MAX_ITEMS + " items");
        }
        for (T item : items) {
            if (item == null) {
                throw new IllegalArgumentException(name + " has an empty item");
            }
        }
        return List.copyOf(items);
    }

    private static void text(String value, String name, boolean required) {
        if (value == null || value.isBlank()) {
            if (required) {
                throw new IllegalArgumentException(name + " is required");
            }
            return;
        }
        if (value.length() > MAX_TEXT) {
            throw new IllegalArgumentException(name + " is at most " + MAX_TEXT + " characters");
        }
    }
}
