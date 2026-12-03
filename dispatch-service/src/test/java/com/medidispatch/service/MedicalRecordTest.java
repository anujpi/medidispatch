package com.medidispatch.service;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.Year;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The medical record's own checks: what a 400 is made of.
 */
class MedicalRecordTest {

    private static MedicalRecord withAllergies(List<MedicalRecord.Allergy> allergies) {
        return new MedicalRecord("B+", false, allergies, List.of(), List.of(), List.of());
    }

    @Test
    void missingListsBecomeEmptyAndTheEmptyRecordHasNothing() {
        MedicalRecord r = new MedicalRecord(null, false, null, null, null, null);

        assertEquals(List.of(), r.allergies());
        assertEquals(List.of(), r.reports());
        assertEquals(r, MedicalRecord.empty());
    }

    @Test
    void onlyRealBloodGroupsAreAccepted() {
        for (String group : MedicalRecord.BLOOD_GROUPS) {
            assertEquals(group, new MedicalRecord(group, false, null, null, null, null).bloodGroup());
        }
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord("C+", false, null, null, null, null));
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord("b+", false, null, null, null, null));
    }

    @Test
    void requiredTextsMustBeThereAndNoTextMayBeTooLong() {
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord.Allergy(" ", "Rash"));
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord.Medicine(null, "5 mg", null));
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord.Report("ECG", null, "Normal"));
        assertThrows(IllegalArgumentException.class,
                () -> new MedicalRecord.Allergy("Penicillin", "x".repeat(MedicalRecord.MAX_TEXT + 1)));
        assertEquals("Rash", new MedicalRecord.Allergy("Penicillin", "Rash").reaction());
        assertNull(new MedicalRecord.Allergy("Penicillin", null).reaction());
    }

    @Test
    void aConditionsYearIsFrom1900ToThisYear() {
        int thisYear = Year.now().getValue();
        assertEquals(thisYear, new MedicalRecord.Condition("Asthma", thisYear).sinceYear());
        assertNull(new MedicalRecord.Condition("Asthma", null).sinceYear());
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord.Condition("Asthma", thisYear + 1));
        assertThrows(IllegalArgumentException.class, () -> new MedicalRecord.Condition("Asthma", 1899));
    }

    @Test
    void aListMayNotBeTooLongOrHoldAnEmptyItem() {
        List<MedicalRecord.Allergy> many = new ArrayList<>();
        for (int i = 0; i <= MedicalRecord.MAX_ITEMS; i++) {
            many.add(new MedicalRecord.Allergy("Substance " + i, null));
        }
        List<MedicalRecord.Allergy> withHole = new ArrayList<>();
        withHole.add(null);

        assertThrows(IllegalArgumentException.class, () -> withAllergies(many));
        assertThrows(IllegalArgumentException.class, () -> withAllergies(withHole));
    }

    @Test
    void theListsCannotBeChangedAfterwards() {
        List<MedicalRecord.Report> reports = new ArrayList<>();
        reports.add(new MedicalRecord.Report("ECG", LocalDate.of(2026, 11, 14), "Sinus rhythm"));
        MedicalRecord r = new MedicalRecord(null, false, null, null, null, reports);

        reports.clear();

        assertEquals(1, r.reports().size());
        assertThrows(UnsupportedOperationException.class, () -> r.reports().clear());
    }
}
