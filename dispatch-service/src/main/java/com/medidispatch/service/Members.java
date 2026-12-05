package com.medidispatch.service;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Patient;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Array;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Member accounts (A1): anyone who proved their phone can make one. A member is a patient row with their own phone,
 * so everything the patient side already does (vitals, help, the case screen) works for them at once.
 */
@Service
public class Members {

    private final DispatchService service;
    private final JdbcClient jdbc;

    /**
     * @param service registers the patient and their record
     * @param jdbc    the database, for what only sign-up asks (date of birth, address, insurance) and the bands
     */
    public Members(DispatchService service, JdbcClient jdbc) {
        this.service = service;
        this.jdbc = jdbc;
    }

    /**
     * What sign-up asks beyond the patient and the record.
     *
     * @param dateOfBirth         required; the age is worked out from it
     * @param address             as the person typed it, optional (the home position is from GPS)
     * @param insuranceProvider   optional
     * @param insurancePolicy     optional
     * @param insuranceValidUntil optional
     */
    public record Extras(LocalDate dateOfBirth, String address, String insuranceProvider, String insurancePolicy,
                         LocalDate insuranceValidUntil) {}

    /**
     * A band someone can pick on the band screen.
     *
     * @param id       for example "apple-watch"
     * @param brand    for example "Apple"
     * @param model    for example "Watch Series 9+"
     * @param measures what it reads, for example HEART_RATE, SPO2, SLEEP
     * @param approved tested for accuracy, so it can be paired; false shows "Being tested"
     */
    public record BandModel(String id, String brand, String model, List<String> measures, boolean approved) {}

    /**
     * Makes the account: the patient, their medical record and the sign-up extras, all or nothing.
     *
     * @param patient the new patient, with their phone set
     * @param record  blood group, allergies and conditions
     * @param extras  date of birth, address, insurance
     * @return the new patient's id
     * @throws IllegalStateException if the phone already has an account (409)
     */
    @Transactional
    public String create(Patient patient, MedicalRecord record, Extras extras) {
        String phone = patient.phone().orElseThrow(() -> new IllegalArgumentException("phone is required"));
        if (service.findPatientByPhone(phone).isPresent()) {
            throw new IllegalStateException("This phone already has an account");
        }
        service.registerPatient(patient);
        service.saveRecord(patient.id(), record);
        jdbc.sql("""
                        UPDATE patients SET date_of_birth = :dob, address_text = :address,
                               insurance_provider = :provider, insurance_policy = :policy,
                               insurance_valid_until = :validUntil
                        WHERE id = :id""")
                .param("dob", extras.dateOfBirth())
                .param("address", extras.address())
                .param("provider", extras.insuranceProvider())
                .param("policy", extras.insurancePolicy())
                .param("validUntil", extras.insuranceValidUntil())
                .param("id", patient.id())
                .update();
        return patient.id();
    }

    /** @return a new member id, "m-" and 8 random hex digits */
    public static String newId() {
        return "m-" + UUID.randomUUID().toString().substring(0, 8);
    }

    /**
     * Sets or replaces the member's emergency contact: the person called when they ask for help.
     *
     * @param patientId the member
     * @param contact   whom to call
     * @throws NotFoundException if there is no such patient
     */
    public void setEmergencyContact(String patientId, Contact contact) {
        int rows = jdbc.sql("UPDATE patients SET emergency_name = :name, emergency_phone = :phone WHERE id = :id")
                .param("name", contact.name())
                .param("phone", contact.phone())
                .param("id", patientId)
                .update();
        if (rows == 0) {
            throw new NotFoundException("Patient " + patientId + " not found");
        }
    }

    /** @return every band, approved ones first, then by brand */
    public List<BandModel> bands() {
        return jdbc.sql("SELECT id, brand, model, measures, approved FROM band_models ORDER BY approved DESC, brand, model")
                .query((rs, n) -> {
                    Array measures = rs.getArray("measures");
                    List<String> list = new ArrayList<>(Arrays.asList((String[]) measures.getArray()));
                    return new BandModel(rs.getString("id"), rs.getString("brand"), rs.getString("model"),
                            list, rs.getBoolean("approved"));
                })
                .list();
    }
}
