package com.medidispatch.service;

import com.medidispatch.core.domain.AssignmentRole;
import com.medidispatch.core.domain.AssignmentStatus;
import com.medidispatch.core.domain.CaseStatus;
import com.medidispatch.core.event.AssignmentStatusChanged;
import com.medidispatch.core.event.CaseStatusChanged;
import com.medidispatch.core.event.ContactLost;
import com.medidispatch.core.event.ContactRegained;
import com.medidispatch.core.event.UnitAssigned;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/**
 * What the case chat says about each engine event, and which events it keeps quiet about. No database needed.
 */
class ChatEventsTest {

    private static final Instant AT = Instant.parse("2026-12-06T02:04:00Z");

    private static String line(AssignmentStatus from, AssignmentStatus to) {
        ChatEvents.Line l = ChatEvents.lineFor(new AssignmentStatusChanged("a1", "c1", "als-3", from, to, AT));
        return l == null ? null : l.text();
    }

    @Test
    void aUnitBeingSentIsAnnouncedAsMainOrSupport() {
        ChatEvents.Line main = ChatEvents.lineFor(new UnitAssigned("a1", "c1", "als-3", AssignmentRole.PRIMARY, AT));
        assertEquals("c1", main.caseId());
        assertEquals(AT, main.at());
        assertEquals("ALS-3 has been sent", main.text());
        assertEquals("NURSE-2 is coming to help too",
                ChatEvents.lineFor(new UnitAssigned("a2", "c1", "nurse-2", AssignmentRole.SUPPORT, AT)).text());
    }

    /** A backup is sent because contact was lost, which the patient is not told. */
    @Test
    void aBackupBeingSentIsNotMentioned() {
        assertNull(ChatEvents.lineFor(new UnitAssigned("a3", "c1", "als-7", AssignmentRole.BACKUP, AT)));
    }

    @Test
    void eachStepOfATripHasItsOwnLine() {
        assertEquals("ALS-3 is on its way", line(AssignmentStatus.ASSIGNED, AssignmentStatus.EN_ROUTE));
        assertEquals("ALS-3 has arrived", line(AssignmentStatus.EN_ROUTE, AssignmentStatus.ARRIVED));
        assertEquals("ALS-3 is taking the patient to hospital", line(AssignmentStatus.ARRIVED, AssignmentStatus.TRANSPORTING));
        assertEquals("ALS-3 has finished", line(AssignmentStatus.TRANSPORTING, AssignmentStatus.DONE));
        assertEquals("ALS-3 can't make it; another unit is being sent", line(AssignmentStatus.EN_ROUTE, AssignmentStatus.FAILED));
        assertEquals("ALS-3 was called away; another unit is being sent", line(AssignmentStatus.EN_ROUTE, AssignmentStatus.CANCELLED));
    }

    /** "No contact" is for the control room only: the patient is not told. */
    @Test
    void losingAndRegainingContactIsNotMentioned() {
        assertNull(ChatEvents.lineFor(new ContactLost("a1", "c1", "als-3", AT)));
        assertNull(ChatEvents.lineFor(new ContactRegained("a1", "c1", "als-3", AT)));
    }

    @Test
    void onlyTheEndOfACaseIsMentioned() {
        assertEquals("This case is closed. The chat is read-only now.", ChatEvents.lineFor(
                new CaseStatusChanged("c1", "p1", CaseStatus.STABILISED, CaseStatus.CLOSED, AT)).text());
        assertEquals("Help was called off.", ChatEvents.lineFor(
                new CaseStatusChanged("c1", "p1", CaseStatus.RESPONDING, CaseStatus.CANCELLED, AT)).text());
        assertNull(ChatEvents.lineFor(new CaseStatusChanged("c1", "p1", CaseStatus.MONITORING, CaseStatus.ALERTED, AT)));
    }
}
