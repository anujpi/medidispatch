package com.medidispatch.service.api;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SignUpRequestTest {

    private static final Coordinates HOME = new Coordinates(12.93, 77.62);

    private static SignUpRequest asha(LocalDate born, Coordinates home, String bloodGroup) {
        return new SignUpRequest("Asha Rao", born, com.medidispatch.core.domain.Sex.FEMALE, bloodGroup, home,
                " 12 MG Road ", List.of("Penicillin"), List.of("Type 2 diabetes"), "", null, null);
    }

    @Test
    void aGoodRequestMakesThePatientRecordAndExtras() {
        LocalDate born = LocalDate.now().minusYears(68).minusDays(1);
        SignUpRequest r = asha(born, HOME, "B+");

        assertEquals(68, r.toPatient("9845012345").details().orElseThrow().age());
        assertEquals("9845012345", r.toPatient("9845012345").phone().orElseThrow());
        assertEquals("Penicillin", r.toRecord().allergies().get(0).substance());
        assertEquals("12 MG Road", r.toExtras().address());
        assertNull(r.toExtras().insuranceProvider());               // blank means none
    }

    @Test
    void badFieldsAreRefused() {
        assertThrows(IllegalArgumentException.class, () -> asha(null, HOME, null));
        assertThrows(IllegalArgumentException.class, () -> asha(LocalDate.now().plusDays(1), HOME, null));
        assertThrows(IllegalArgumentException.class, () -> asha(LocalDate.now().minusYears(130), HOME, null));
        assertThrows(IllegalArgumentException.class, () -> asha(LocalDate.of(1957, 3, 14), null, null));
        assertThrows(IllegalArgumentException.class, () -> asha(LocalDate.of(1957, 3, 14), new Coordinates(95.0, 0.0), null));
        assertThrows(IllegalArgumentException.class, () -> asha(LocalDate.of(1957, 3, 14), HOME, "C+"));
    }
}
