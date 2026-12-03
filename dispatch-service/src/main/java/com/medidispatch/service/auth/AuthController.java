package com.medidispatch.service.auth;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Optional;

/**
 * Logging in with a phone: ask for a code, then trade the code for a token. These two endpoints are the only ones
 * under /api that work without a token.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final PhoneDirectory directory;
    private final OtpStore codes;
    private final OtpSender sender;
    private final TokenIssuer tokens;

    /**
     * @param directory who a phone belongs to
     * @param codes     the pending login codes
     * @param sender    how a code reaches the phone
     * @param tokens    makes the token
     */
    public AuthController(PhoneDirectory directory, OtpStore codes, OtpSender sender, TokenIssuer tokens) {
        this.directory = directory;
        this.codes = codes;
        this.sender = sender;
        this.tokens = tokens;
    }

    /**
     * @param phone the number, in any formatting
     */
    public record CodeRequest(String phone) {}

    /**
     * @param phone the number the code was sent to
     * @param code  the 6 digits
     */
    public record TokenRequest(String phone, String code) {}

    /**
     * {@code POST /api/auth/code {"phone": "..."}}: sends a login code if the number is registered. Always 202, the
     * same for a known and an unknown number, so nobody can use it to find out which numbers exist.
     *
     * @param request the phone
     */
    @PostMapping("/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void code(@RequestBody CodeRequest request) {
        Optional<Identity> who = directory.find(request.phone());
        if (who.isPresent()) {
            Optional<String> code = codes.issue(who.get().phone());
            if (code.isPresent()) {
                sender.send(who.get().phone(), code.get());
            }
        }
    }

    /**
     * {@code POST /api/auth/token {"phone": "...", "code": "123456"}}: the token for a right code; 401 for a wrong,
     * used or expired code, or an unknown number (the same answer for all of them).
     *
     * @param request the phone and the code
     * @return the token, the role, the hospital or unit, and the expiry
     */
    @PostMapping("/token")
    public TokenIssuer.Token token(@RequestBody TokenRequest request) {
        Optional<Identity> who = directory.find(request.phone());
        if (who.isEmpty() || !codes.verify(who.get().phone(), request.code())) {
            throw new BadCredentialsException("Wrong or expired code");
        }
        return tokens.issue(who.get());
    }
}
