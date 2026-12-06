package com.medidispatch.service.api;

/**
 * Someone is sending faster than a person types (more than 20 chat messages a minute). {@link ApiErrors} answers
 * 429 Too Many Requests with the message.
 */
public class TooFastException extends RuntimeException {

    /**
     * @param message what to tell them, in plain words
     */
    public TooFastException(String message) {
        super(message);
    }
}
