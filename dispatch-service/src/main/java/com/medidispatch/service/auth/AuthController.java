package com.medidispatch.service.auth;

import jakarta.servlet.http.HttpServletRequest;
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
 *
 * <p>Any number can ask for a code (A1: anyone can make an account). A number nobody knows yet gets a NEWCOMER token,
 * good only for making the account ({@code POST /api/me}). Requests are limited per number and per address
 * ({@link CodeLimiter}).
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final PhoneDirectory directory;
    private final OtpStore codes;
    private final OtpSender sender;
    private final TokenIssuer tokens;
    private final CodeLimiter limiter;
    private final int perPhone;
    private final int perAddress;

    /**
     * @param directory who a phone belongs to
     * @param codes     the pending login codes
     * @param sender    how a code reaches the phone
     * @param tokens    makes the token
     * @param limiter   counts code requests
     * @param limits    how many codes a number, and an address, may ask for in an hour
     */
    public AuthController(PhoneDirectory directory, OtpStore codes, OtpSender sender, TokenIssuer tokens,
                          CodeLimiter limiter, CodeLimits limits) {
        this.directory = directory;
        this.codes = codes;
        this.sender = sender;
        this.tokens = tokens;
        this.limiter = limiter;
        this.perPhone = limits.perPhone();
        this.perAddress = limits.perAddress();
    }

    /**
     * @param perPhone   codes one number may ask for in an hour
     * @param perAddress codes one address (IP) may ask for in an hour, across numbers
     */
    public record CodeLimits(int perPhone, int perAddress) {}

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
     * {@code POST /api/auth/code {"phone": "..."}}: sends a login code to any 10-digit number. Always 202, the same
     * for a known and an unknown number, a bad number and a refused one, so nobody can use it to find out which
     * numbers have accounts. Nothing is sent when the number or the address has asked too often this hour, or the
     * last code is under 30 seconds old.
     *
     * @param request the phone
     * @param http    the request, for the caller's address
     */
    @PostMapping("/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void code(@RequestBody CodeRequest request, HttpServletRequest http) {
        String phone = Phones.normalise(request.phone());
        if (phone.length() != 10) {
            return;
        }
        // address first: a flood of numbers from one place must not use up each number's own allowance
        if (!limiter.allow("ip:" + http.getRemoteAddr(), perAddress) || !limiter.allow("phone:" + phone, perPhone)) {
            return;
        }
        Optional<String> code = codes.issue(phone);
        if (code.isPresent()) {
            sender.send(phone, code.get());
        }
    }

    /**
     * {@code POST /api/auth/token {"phone": "...", "code": "123456"}}: the token for a right code; 401 for a wrong,
     * used or expired code (the same answer for all of them). A number with no account gets a NEWCOMER token.
     *
     * @param request the phone and the code
     * @return the token, the role, the hospital or unit, and the expiry
     */
    @PostMapping("/token")
    public TokenIssuer.Token token(@RequestBody TokenRequest request) {
        String phone = Phones.normalise(request.phone());
        if (phone.length() != 10 || !codes.verify(phone, request.code())) {
            throw new BadCredentialsException("Wrong or expired code");
        }
        return tokens.issue(directory.find(phone).orElse(Identity.newcomer(phone)));
    }
}
