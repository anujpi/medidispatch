package com.medidispatch.core.event;

import java.time.Instant;

/**
 * A unit on its way has gone quiet or stopped moving, and its trip is now marked "no contact". The trip is still
 * EN_ROUTE. Published once when the mark goes on, so the control room can be told.
 *
 * @param assignmentId the trip concerned
 * @param caseId       the case the trip serves
 * @param resourceId   the unit on the trip
 * @param occurredAt   when it happened
 */
public record ContactLost(String assignmentId, String caseId, String resourceId,
                          Instant occurredAt) implements DomainEvent {

    /**
     * Validates the event.
     *
     * @throws IllegalArgumentException if an id is blank or any field is missing
     */
    public ContactLost {
        Checks.id(assignmentId, "assignmentId");
        Checks.id(caseId, "caseId");
        Checks.id(resourceId, "resourceId");
        Checks.notNull(occurredAt, "occurredAt");
    }
}
