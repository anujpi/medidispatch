package com.medidispatch.service.auth;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.FacilityKind;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.service.DispatchService;
import com.medidispatch.service.FacilityInfo;
import com.medidispatch.service.PatientInfo;
import com.medidispatch.core.domain.Sex;
import com.medidispatch.service.LiveSnapshot;
import com.medidispatch.service.UnitInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * Who a phone belongs to: an operator from the configuration, a hospital by its phone, a crew by its driver's phone;
 * formatting never matters, and unknown or short numbers are nobody.
 */
class PhoneDirectoryTest {

    private final DispatchService service = mock(DispatchService.class);
    private PhoneDirectory directory;

    @BeforeEach
    void aSmallCity() {
        FacilityInfo hospital = new FacilityInfo("blr-h-jayanagar", "Jayanagar Hospital", FacilityKind.HOSPITAL,
                12.92, 77.59, Set.of(), true, "+91 80 4100 1002");
        FacilityInfo clinic = new FacilityInfo("blr-c-hsr", "HSR Clinic", FacilityKind.CLINIC, 12.91, 77.64,
                Set.of(), true, "+91 80 4200 2001");
        UnitInfo als1 = new UnitInfo("als-1", ResourceType.AMBULANCE_ALS, ResourceStatus.AVAILABLE, 12.93, 77.62,
                null, "blr-h-jayanagar", new Contact("Ravi Kumar", "+91 98450 77777"));
        UnitInfo nurse = new UnitInfo("nurse-1", ResourceType.NURSE, ResourceStatus.AVAILABLE, 12.93, 77.62,
                null, "blr-c-hsr", null);
        when(service.facilities()).thenReturn(List.of(hospital, clinic));
        when(service.snapshot()).thenReturn(new LiveSnapshot(Instant.now(), List.of(als1, nurse), List.of(),
                List.of(), List.of(hospital, clinic)));
        when(service.findPatientByPhone("7000000001")).thenReturn(Optional.of(new PatientInfo("p001", 12.94, 77.6,
                "Asha Rao", 68, Sex.FEMALE, null)));
        directory = new PhoneDirectory(List.of("+91 98450 12345", " "), service);
    }

    @Test
    void aPatientIsRecognisedByTheirOwnPhone() {
        assertEquals(new Identity("7000000001", Role.PATIENT, null, null, "p001"),
                directory.find("+91 70000 00001").orElseThrow());
    }

    @Test
    void anOperatorIsRecognisedWhateverTheFormatting() {
        Identity who = directory.find("098450-12345").orElseThrow();

        assertEquals(new Identity("9845012345", Role.OPERATOR, null, null), who);
        assertEquals(who, directory.find("9845012345").orElseThrow());
    }

    @Test
    void aHospitalLogsInWithItsOwnPhone() {
        assertEquals(new Identity("8041001002", Role.HOSPITAL, "blr-h-jayanagar", null),
                directory.find("+91 80 4100 1002").orElseThrow());
    }

    @Test
    void aClinicIsNotAHospitalLogin() {
        assertEquals(Optional.empty(), directory.find("+91 80 4200 2001"));
    }

    @Test
    void aCrewLogsInWithItsDriversPhone() {
        assertEquals(new Identity("9845077777", Role.CREW, null, "als-1"),
                directory.find("98450 77777").orElseThrow());
    }

    @Test
    void anUnknownOrShortNumberIsNobody() {
        assertEquals(Optional.empty(), directory.find("+91 99999 99999"));
        assertEquals(Optional.empty(), directory.find("12345"));
        assertEquals(Optional.empty(), directory.find(null));
    }
}
