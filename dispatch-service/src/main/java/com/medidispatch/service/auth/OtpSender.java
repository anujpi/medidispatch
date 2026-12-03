package com.medidispatch.service.auth;

/**
 * Port: how a login code reaches the person. An SMS gateway in production; {@link LogOtpSender} for now, so the
 * demo needs no SMS account.
 */
public interface OtpSender {

    /**
     * Sends a login code.
     *
     * @param phone the recipient's normalised number
     * @param code  the 6-digit code
     */
    void send(String phone, String code);
}
