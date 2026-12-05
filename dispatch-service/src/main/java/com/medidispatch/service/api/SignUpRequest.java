package com.medidispatch.service.api;

import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.Sex;
import com.medidispatch.service.MedicalRecord;
import com.medidispatch.service.Members;

import java.time.LocalDate;
import java.time.Period;
import java.util.ArrayList;
import java.util.List;

/**
 * Body of {@code POST /api/me}, the "About you" screen:
 * {@code {"name": "Asha Rao", "dateOfBirth": "1957-03-14", "sex": "FEMALE", "bloodGroup": "B+",
 * "home": {"latitude": 12.93, "longitude": 77.62}, "address": "12 MG Road", "allergies": ["Penicillin"],
 * "conditions": ["Type 2 diabetes"], "insuranceProvider": "Star Health", "insurancePolicy": "P-123",
 * "insuranceValidUntil": "2027-03-31"}}.
 *
 * @param name                required
 * @param dateOfBirth         required, not in the future, at most 120 years ago
 * @param sex                 FEMALE, MALE or OTHER; required
 * @param bloodGroup          A+ ... O-, or null if not known
 * @param home                where they live, from the phone's GPS; required (the ambulance goes there)
 * @param address             the address as typed, for the crew to read; optional
 * @param allergies           what they must not be given; optional
 * @param conditions          long-term illnesses; optional
 * @param insuranceProvider   optional
 * @param insurancePolicy     optional
 * @param insuranceValidUntil optional
 */
public record SignUpRequest(String name, LocalDate dateOfBirth, Sex sex, String bloodGroup, Coordinates home,
                            String address, List<String> allergies, List<String> conditions,
                            String insuranceProvider, String insurancePolicy, LocalDate insuranceValidUntil) {

    /**
     * Checks everything while Jackson reads the body, so a bad one is a 400 before anything is stored.
     *
     * @throws IllegalArgumentException for a missing or bad field
     */
    public SignUpRequest {
        if (dateOfBirth == null) {
            throw new IllegalArgumentException("dateOfBirth is required");
        }
        if (dateOfBirth.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("dateOfBirth cannot be in the future");
        }
        if (home == null) {
            throw new IllegalArgumentException("home is required");
        }
        home.toLocation();                                          // checks the ranges
        address = optional(address, "address");
        insuranceProvider = optional(insuranceProvider, "insuranceProvider");
        insurancePolicy = optional(insurancePolicy, "insurancePolicy");
        new PersonDetails(name, age(dateOfBirth), sex);             // checks name, age and sex
        record(bloodGroup, allergies, conditions);                  // checks the record
    }

    /**
     * @param phone the proved phone, last 10 digits
     * @return the new patient, with a fresh id and no emergency contact yet (the next screen asks)
     */
    Patient toPatient(String phone) {
        return new Patient(Members.newId(), home.toLocation(), new PersonDetails(name, age(dateOfBirth), sex), null)
                .withPhone(phone);
    }

    /** @return the medical record sign-up fills in */
    MedicalRecord toRecord() {
        return record(bloodGroup, allergies, conditions);
    }

    /** @return what only sign-up asks */
    Members.Extras toExtras() {
        return new Members.Extras(dateOfBirth, address, insuranceProvider, insurancePolicy, insuranceValidUntil);
    }

    /**
     * @param dateOfBirth the birthday
     * @return full years today
     */
    static int age(LocalDate dateOfBirth) {
        return Period.between(dateOfBirth, LocalDate.now()).getYears();
    }

    private static MedicalRecord record(String bloodGroup, List<String> allergies, List<String> conditions) {
        List<MedicalRecord.Allergy> a = new ArrayList<>();
        if (allergies != null) {
            for (String s : allergies) {
                a.add(new MedicalRecord.Allergy(s, null));
            }
        }
        List<MedicalRecord.Condition> c = new ArrayList<>();
        if (conditions != null) {
            for (String s : conditions) {
                c.add(new MedicalRecord.Condition(s, null));
            }
        }
        return new MedicalRecord(bloodGroup, false, a, c, List.of(), List.of());
    }

    private static String optional(String text, String field) {
        if (text == null || text.isBlank()) {
            return null;
        }
        if (text.length() > MedicalRecord.MAX_TEXT) {
            throw new IllegalArgumentException(field + " is longer than " + MedicalRecord.MAX_TEXT + " characters");
        }
        return text.strip();
    }
}
