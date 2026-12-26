package com.medidispatch.core.event;

import java.time.Instant;

/**
 * A marked unit is heard and moving again, or has reached the patient, and the "no contact" mark is off.
 *
 * @param assignmentId the trip concerned
 * @param caseId       the case the trip serves
 * @param resourceId   the unit on the trip
 * @param occurredAt   when it happened
 */
public record ContactRegained(String assignmentId, String caseId, String resourceId,
                              Instant occurredAt) implements DomainEvent {

    /**
     * Validates the event.
     *
     * @throws IllegalArgumentException if an id is blank or any field is missing
     */
    public ContactRegained {
        Checks.id(assignmentId, "assignmentId");
        Checks.id(caseId, "caseId");
        Checks.id(resourceId, "resourceId");
        Checks.notNull(occurredAt, "occurredAt");
    }
}
