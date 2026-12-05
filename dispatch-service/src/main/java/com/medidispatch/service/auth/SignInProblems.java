package com.medidispatch.service.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import tools.jackson.databind.json.JsonMapper;

/**
 * The 401 answer, written by Spring Security before any controller runs: a ProblemDetail that says which case it is.
 * No token: {@code SIGN_IN} "Sign in to continue."; a token that is expired or broken: {@code SIGN_IN_ENDED}; a
 * device key that is unknown or switched off: {@code DEVICE_KEY} ({@link #deviceRefused}). Also the 403 for the one
 * URL rule about roles (a device calling anything but readings); every other 403 comes from ApiErrors.
 */
public class SignInProblems implements AuthenticationEntryPoint, AccessDeniedHandler {

    private final JsonMapper json;

    /** @param json writes the body */
    public SignInProblems(JsonMapper json) {
        this.json = json;
    }

    @Override
    public void commence(HttpServletRequest request, HttpServletResponse response, AuthenticationException e)
            throws IOException {
        boolean hadToken = request.getHeader(HttpHeaders.AUTHORIZATION) != null;
        write(request, response, hadToken ? "SIGN_IN_ENDED" : "SIGN_IN", hadToken
                ? "Your sign-in has ended (they last one 12-hour shift). Sign in again."
                : "Sign in to continue.");
    }

    /**
     * A device key that is unknown or switched off.
     *
     * @param request  the request
     * @param response where the 401 is written
     * @throws IOException if the response cannot be written
     */
    public void deviceRefused(HttpServletRequest request, HttpServletResponse response) throws IOException {
        write(request, response, "DEVICE_KEY", "This device isn't paired, or its key was switched off.");
    }

    /** A device calling something other than {@code POST /api/readings}. */
    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response, AccessDeniedException e)
            throws IOException {
        write(request, response, HttpStatus.FORBIDDEN, "Not allowed", "READINGS_ONLY",
                "A device can only send readings.");
    }

    private void write(HttpServletRequest request, HttpServletResponse response, String reason, String detail)
            throws IOException {
        write(request, response, HttpStatus.UNAUTHORIZED, "Sign in needed", reason, detail);
    }

    private void write(HttpServletRequest request, HttpServletResponse response, HttpStatus status, String title,
                       String reason, String detail) throws IOException {
        // the same fields Spring writes for a ProblemDetail, plus reason
        Map<String, Object> problem = new LinkedHashMap<>();
        problem.put("type", "about:blank");
        problem.put("title", title);
        problem.put("status", status.value());
        problem.put("detail", detail);
        problem.put("instance", request.getRequestURI());
        problem.put("reason", reason);
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        json.writeValue(response.getOutputStream(), problem);
    }
}
