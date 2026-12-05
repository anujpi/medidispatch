package com.medidispatch.service.auth;

import com.medidispatch.core.domain.FacilityKind;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.FacilityInfo;
import com.medidispatch.service.PatientInfo;
import com.medidispatch.service.UnitInfo;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Who a phone number belongs to, from what the system already knows: there is no user table yet. An operator's
 * number is in the configuration ({@code medidispatch.security.operators}), a hospital logs in with its registered
 * phone, a crew with its driver's phone, and a patient with their own (SEC2b).
 */
// ponytail: one login per hospital and per unit, looked up by scanning facilities and units on every login (a few
// dozen of each). Real staff accounts, several people per hospital, need a users table (BACKLOG).
public class PhoneDirectory {

    private final List<String> operators;
    private final DispatchService service;

    /**
     * @param operators the operators' phone numbers, in any formatting
     * @param service   where the hospitals' and drivers' phones are read
     */
    public PhoneDirectory(List<String> operators, DispatchService service) {
        this.operators = new ArrayList<>();
        for (String phone : operators) {
            String number = Phones.normalise(phone);
            if (!number.isEmpty()) {
                this.operators.add(number);
            }
        }
        this.service = service;
    }

    /**
     * @param phone the number as typed
     * @return who it belongs to, operators first; empty for an unknown number or one without 10 digits
     */
    public Optional<Identity> find(String phone) {
        String number = Phones.normalise(phone);
        if (number.length() != 10) {
            return Optional.empty();
        }
        if (operators.contains(number)) {
            return Optional.of(new Identity(number, Role.OPERATOR, null, null));
        }
        for (FacilityInfo f : service.facilities()) {
            if (f.kind() == FacilityKind.HOSPITAL && f.phone() != null && Phones.normalise(f.phone()).equals(number)) {
                return Optional.of(new Identity(number, Role.HOSPITAL, f.id(), null));
            }
        }
        for (UnitInfo u : service.snapshot().units()) {
            if (u.driver() != null && Phones.normalise(u.driver().phone()).equals(number)) {
                return Optional.of(new Identity(number, Role.CREW, null, u.id()));
            }
        }
        Optional<PatientInfo> patient = service.findPatientByPhone(number);
        if (patient.isPresent()) {
            return Optional.of(new Identity(number, Role.PATIENT, null, null, patient.get().id()));
        }
        return Optional.empty();
    }
}
