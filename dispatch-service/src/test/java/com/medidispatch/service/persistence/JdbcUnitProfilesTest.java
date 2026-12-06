package com.medidispatch.service.persistence;

import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Resource;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.service.UnitProfile;
import com.medidispatch.service.UnitProfile.StaffMember;
import com.medidispatch.service.UnitProfile.StaffRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import tools.jackson.databind.json.JsonMapper;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Unit profiles on a real Postgres: the whole profile survives the round trip, a new unit reads as an empty profile,
 * one line rings one unit, and the profile and the unit adapter never overwrite each other's columns.
 */
class JdbcUnitProfilesTest {

    private static final Location JAYANAGAR = new Location(12.925, 77.5938);

    private JdbcResourceRepository units;
    private JdbcUnitProfiles profiles;

    @BeforeEach
    void twoUnits() {
        TestDatabase.reset();
        units = new JdbcResourceRepository(TestDatabase.jdbc());
        profiles = new JdbcUnitProfiles(TestDatabase.jdbc(), JsonMapper.builder().build());
        units.save(new Resource("als-3", ResourceType.AMBULANCE_ALS, JAYANAGAR, null,
                new Contact("Ravi Kumar", "+91 98450 11111")));
        units.save(new Resource("nurse-2", ResourceType.NURSE, JAYANAGAR));
    }

    private static UnitProfile als3() {
        return new UnitProfile("KA 01 AB 1234", "+91 80 4700 2031",
                List.of(new StaffMember("Ravi Kumar", StaffRole.DRIVER, null),
                        new StaffMember("Meena S", StaffRole.PARAMEDIC, "Diploma in Paramedicine")),
                List.of("Defibrillator", "Oxygen", "Stretcher"));
    }

    @Test
    void aNewUnitHasAnEmptyProfile() {
        assertEquals(Optional.of(UnitProfile.empty()), profiles.find("als-3"));
        assertEquals(Optional.empty(), profiles.find("nobody"));
    }

    @Test
    void theWholeProfileSurvivesTheRoundTrip() {
        profiles.save("als-3", als3());

        assertEquals(als3(), profiles.find("als-3").orElseThrow());
    }

    @Test
    void savingAgainReplacesTheProfileAndFreesTheLine() {
        profiles.save("als-3", als3());

        profiles.save("als-3", UnitProfile.empty());
        profiles.save("nurse-2", new UnitProfile(null, "+91 80 4700 2031", null, null));   // the line is free again

        assertEquals(UnitProfile.empty(), profiles.find("als-3").orElseThrow());
        assertEquals("+91 80 4700 2031", profiles.find("nurse-2").orElseThrow().connectLine());
    }

    @Test
    void oneLineRingsOneUnit() {
        profiles.save("als-3", als3());

        assertThrows(DuplicateKeyException.class,
                () -> profiles.save("nurse-2", new UnitProfile(null, "+91 80 4700 2031", null, null)));
    }

    @Test
    void theProfileAndTheUnitAdapterKeepToTheirOwnColumns() {
        profiles.save("als-3", als3());
        Resource unit = units.findById("als-3").orElseThrow();
        unit.transitionTo(ResourceStatus.OFFLINE);

        units.save(unit);                                          // must not wipe the profile

        assertEquals(als3(), profiles.find("als-3").orElseThrow());
        profiles.save("als-3", UnitProfile.empty());               // must not touch the driver or the status
        Resource after = units.findById("als-3").orElseThrow();
        assertEquals(ResourceStatus.OFFLINE, after.status());
        assertEquals("+91 98450 11111", after.driver().orElseThrow().phone());
    }

    @Test
    void aProfileForAUnitThatDoesNotExistIsRefused() {
        assertThrows(IllegalStateException.class, () -> profiles.save("nobody", als3()));
    }
}
