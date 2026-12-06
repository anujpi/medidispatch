package com.medidispatch.service;

import com.medidispatch.service.UnitProfile.StaffMember;
import com.medidispatch.service.UnitProfile.StaffRole;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

/** The checks a unit profile makes when it is built, so a broken request body is a 400 before anything is stored. */
class UnitProfileTest {

    private static final StaffMember RAVI = new StaffMember("Ravi Kumar", StaffRole.DRIVER, null);

    @Test
    void aFullProfileIsKept() {
        UnitProfile p = new UnitProfile("KA 01 AB 1234", "+91 80 4700 2031",
                List.of(RAVI, new StaffMember("Meena S", StaffRole.PARAMEDIC, "Diploma in Paramedicine")),
                List.of("Defibrillator", "Oxygen"));

        assertEquals("+91 80 4700 2031", p.connectLine());
        assertEquals(2, p.staff().size());
        assertEquals(List.of("Defibrillator", "Oxygen"), p.equipment());
    }

    @Test
    void missingListsBecomeEmptyAndNothingIsRequired() {
        assertEquals(UnitProfile.empty(), new UnitProfile(null, null, null, null));
    }

    @Test
    void theListsCannotBeChangedFromOutside() {
        List<String> kit = new ArrayList<>(List.of("Oxygen"));
        UnitProfile p = new UnitProfile(null, null, null, kit);
        kit.add("Stretcher");

        assertEquals(List.of("Oxygen"), p.equipment());
        assertThrows(UnsupportedOperationException.class, () -> p.equipment().add("Stretcher"));
    }

    @Test
    void theConnectingLineMustBeAPhoneNumber() {
        assertThrows(IllegalArgumentException.class, () -> new UnitProfile(null, "call the depot", null, null));
        assertThrows(IllegalArgumentException.class, () -> new UnitProfile(null, "123", null, null));
    }

    @Test
    void everyPersonNeedsANameAndARole() {
        assertThrows(IllegalArgumentException.class, () -> new StaffMember(" ", StaffRole.NURSE, null));
        assertThrows(IllegalArgumentException.class, () -> new StaffMember("Priya Nair", null, null));
    }

    @Test
    void tooManyOrEmptyItemsAreRefused() {
        List<StaffMember> crowd = new ArrayList<>();
        for (int i = 0; i <= UnitProfile.MAX_STAFF; i++) {
            crowd.add(RAVI);
        }
        assertThrows(IllegalArgumentException.class, () -> new UnitProfile(null, null, crowd, null));

        List<String> withGap = new ArrayList<>();
        withGap.add(null);
        assertThrows(IllegalArgumentException.class, () -> new UnitProfile(null, null, null, withGap));
        assertThrows(IllegalArgumentException.class, () -> new UnitProfile(null, null, null, List.of(" ")));
        assertThrows(IllegalArgumentException.class,
                () -> new UnitProfile("x".repeat(UnitProfile.MAX_TEXT + 1), null, null, null));
    }
}
