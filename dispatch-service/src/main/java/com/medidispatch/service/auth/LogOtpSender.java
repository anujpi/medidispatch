package com.medidispatch.service.auth;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The development {@link OtpSender}: writes the code to the service's log instead of sending an SMS. Only the last
 * four digits of the phone are logged.
 */
// ponytail: codes in the log are for development only; production needs an SMS OtpSender (and no codes logged).
public class LogOtpSender implements OtpSender {

    private static final Logger log = LoggerFactory.getLogger(LogOtpSender.class);

    @Override
    public void send(String phone, String code) {
        String end = phone.length() > 4 ? phone.substring(phone.length() - 4) : phone;
        log.info("Login code for the phone ending {}: {}", end, code);
    }
}
