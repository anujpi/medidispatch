package com.medidispatch.service.auth;

import org.springframework.security.access.AccessDeniedException;

/**
 * "You are signed in, but this is not yours" (403), with a sentence a person can understand and a short reason code
 * the web app can act on ({@code CONTROL_ROOM_ONLY}, {@code NOT_YOUR_HOSPITAL}, {@code NOT_YOUR_UNIT},
 * {@code NOT_YOUR_PATIENT}). {@link com.medidispatch.service.api.ApiErrors} turns it into a ProblemDetail with both.
 */
public class Refused extends AccessDeniedException {

    private final String reason;

    /**
     * @param reason  the code, e.g. NOT_YOUR_PATIENT
     * @param message what the person reads
     */
    public Refused(String reason, String message) {
        super(message);
        this.reason = reason;
    }

    /** @return the code, e.g. NOT_YOUR_PATIENT */
    public String reason() {
        return reason;
    }
}
