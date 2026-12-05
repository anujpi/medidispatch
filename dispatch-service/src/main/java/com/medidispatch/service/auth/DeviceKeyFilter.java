package com.medidispatch.service.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.preauth.PreAuthenticatedAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.Optional;

/**
 * The second way to sign in (SEC2b): a paired wearable sends {@code Authorization: Device <key>}. Runs before the JWT
 * filter. A good key puts a DEVICE {@link Caller} for its patient into the SecurityContext (the JWT filter then sees
 * no Bearer token and leaves the request alone); a bad key is answered 401 here. Any other request passes untouched.
 */
public class DeviceKeyFilter extends OncePerRequestFilter {

    static final String SCHEME = "Device ";

    private final DeviceKeys keys;
    private final SignInProblems problems;

    /**
     * @param keys     checks the key
     * @param problems writes the 401
     */
    public DeviceKeyFilter(DeviceKeys keys, SignInProblems problems) {
        this.keys = keys;
        this.problems = problems;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(SCHEME)) {
            chain.doFilter(request, response);
            return;
        }
        Optional<String> patient = keys.check(header.substring(SCHEME.length()).trim());
        if (patient.isEmpty()) {
            problems.deviceRefused(request, response);
            return;
        }
        Caller device = new Caller("device", Role.DEVICE, null, null, patient.get());
        PreAuthenticatedAuthenticationToken auth = new PreAuthenticatedAuthenticationToken(device, null,
                List.of(new SimpleGrantedAuthority("ROLE_DEVICE")));
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(auth);
        SecurityContextHolder.setContext(context);
        try {
            chain.doFilter(request, response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
