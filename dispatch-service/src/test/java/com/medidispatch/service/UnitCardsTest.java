package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.Consciousness;
import com.medidispatch.core.domain.Contact;
import com.medidispatch.core.domain.Facility;
import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.Patient;
import com.medidispatch.core.domain.PersonDetails;
import com.medidispatch.core.domain.ResourceStatus;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.core.domain.RiskBand;
import com.medidispatch.core.domain.Sex;
import com.medidispatch.core.domain.VitalsReading;
import com.medidispatch.service.UnitProfile.StaffRole;
import com.medidispatch.service.persistence.TestDatabase;
import com.medidispatch.service.persistence.TestDatabaseConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

import java.time.Instant;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The hover card on the whole application: it follows the unit's trip, counts today's trips, remembers a breakdown,
 * and the patient's help screen shows the unit's connecting line, never the driver's own phone.
 */
@SpringBootTest
@Import(TestDatabaseConfig.class)
class UnitCardsTest {

    private static final Location HOME = new Location(28.6139, 77.2090);
    private static final Location NEARBY = new Location(28.6200, 77.2150);
    private static final Contact RAVI = new Contact("Ravi Kumar", "+91 98450 67890");

    @Autowired
    private DispatchService service;

    @Autowired
    private UnitCards cards;

    @BeforeEach
    void emptyTables() {
        TestDatabase.resetApp();
        service.registerFacility(Facility.hospital("h-apollo", "Apollo", new Location(28.70, 77.21), Set.of(), true));
    }

    /**
     * Empties the tables again afterwards. The breakdown test leaves a CRITICAL case queued with no unit able to
     * serve it, and the dispatcher only ever looks at the most urgent case (head-of-line blocking, docs/BACKLOG.md): left
     * behind, it would stop every other test class's dispatch on the shared database.
     */
    @AfterEach
    void leaveNothingQueued() {
        TestDatabase.resetApp();
    }

    private static VitalsReading critical(String patientId) {
        return new VitalsReading(patientId, Instant.now(), 150, 80, 80, 50, 35, 39.5, Consciousness.UNRESPONSIVE);
    }

    @Test
    void theCardFollowsTheTripAndTheHelpScreenShowsTheLineNotThePhone() {
        service.registerPatient(new Patient("p1", HOME, new PersonDetails("Asha Rao", 68, Sex.FEMALE), null));
        service.registerUnit("u1", ResourceType.AMBULANCE_ALS, NEARBY, "h-apollo", RAVI);
        cards.saveProfile("u1", new UnitProfile("DL 01 AB 1234", "+91 80 4700 2031", null, null));

        UnitCard free = cards.cardOf("u1").orElseThrow();
        assertNull(free.trip());
        assertEquals(0, free.tripsToday());
        assertEquals("Apollo", free.baseName());

        service.submitReading(critical("p1"));
        service.tick();

        UnitCard busy = cards.cardOf("u1").orElseThrow();
        assertEquals("Asha Rao", busy.trip().patientName());
        assertEquals(RiskBand.CRITICAL, busy.trip().band());
        assertEquals(AssignmentRole.PRIMARY, busy.trip().role());
        assertEquals(1, busy.tripsToday());
        assertEquals("+91 80 4700 2031", busy.connectLine());
        assertNull(busy.lastProblem());

        HelpInfo help = service.helpFor("p1").orElseThrow();
        assertEquals("Ravi", help.driverName());
        assertEquals("+91 80 4700 2031", help.connectLine());              // the line, not +91 98450 67890

        service.takeOutOfService("u1", "Flat tyre");

        UnitCard broken = cards.cardOf("u1").orElseThrow();
        assertEquals(ResourceStatus.OFFLINE, broken.status());
        assertNull(broken.trip());
        assertEquals(AssignmentStatus.FAILED, broken.lastProblem().status());
        assertEquals(1, broken.tripsToday());
    }

    @Test
    void aNurseWithoutAProfileIsListedAsTheNurse() {
        service.registerUnit("n1", ResourceType.NURSE, NEARBY, "h-apollo", new Contact("Priya Nair", "+91 98450 22222"));

        UnitCard card = cards.cardOf("n1").orElseThrow();

        assertEquals(1, card.staff().size());
        assertEquals("Priya Nair", card.staff().get(0).name());
        assertEquals(StaffRole.NURSE, card.staff().get(0).role());
        assertNull(card.connectLine());
    }

    @Test
    void aUnitWithNoLineGivesThePatientNoNumber() {
        service.registerPatient(new Patient("p2", HOME));
        service.registerUnit("u2", ResourceType.AMBULANCE_ALS, NEARBY, "h-apollo", RAVI);
        service.submitReading(critical("p2"));
        service.tick();

        HelpInfo help = service.helpFor("p2").orElseThrow();

        assertEquals("Ravi", help.driverName());
        assertNull(help.connectLine());                                     // nothing, rather than the personal phone
    }

    @Test
    void unknownUnitsHaveNoCard() {
        assertEquals(Optional.empty(), cards.cardOf("nobody"));
        assertThrows(NotFoundException.class, () -> cards.saveProfile("nobody", UnitProfile.empty()));
    }
}
