package com.medidispatch.service.auth;

import com.medidispatch.service.DispatchService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.json.JsonMapper;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.List;

/**
 * The login rules (SEC1): every /api call needs a valid token, except /api/auth/**. Stateless: no server session
 * and no cookie, so CSRF protection (which guards cookies) is off; each request carries
 * {@code Authorization: Bearer <token>}, or a paired wearable {@code Authorization: Device <key>}
 * ({@link DeviceKeyFilter}). A missing, broken or expired token, or a bad device key, is a 401 ({@link SignInProblems}).
 *
 * <p>The one URL rule about roles: a device may only call {@code POST /api/readings}. Everything else each role may
 * do (SEC2a) is not in the URL rules here: every controller method carries a
 * {@code @PreAuthorize("@access...")} ({@link Access}), turned on by {@code @EnableMethodSecurity}. Spring wraps the
 * controller in a proxy that asks {@link Access} before the method runs; a refusal is a 403 ({@link Refused}).
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private static final Logger log = LoggerFactory.getLogger(SecurityConfig.class);

    /** The default secret in application.properties; fine on a laptop, never anywhere else. */
    static final String DEV_SECRET = "dev-only-secret-change-me-dev-only-secret-change-me";

    /**
     * @param http Spring Security's builder
     * @return the filter chain for every request
     * @throws Exception as HttpSecurity declares
     */
    @Bean
    SecurityFilterChain api(HttpSecurity http, JsonMapper json, DeviceKeys keys) throws Exception {
        SignInProblems problems = new SignInProblems(json);
        http
                .addFilterBefore(new DeviceKeyFilter(keys, problems), BearerTokenAuthenticationFilter.class)
                .csrf((csrf) -> csrf.disable())
                .sessionManagement((s) -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests((auth) -> auth
                        .requestMatchers("/api/auth/**").permitAll()
                        // a wearable may only send readings: everything else needs a person
                        .requestMatchers(HttpMethod.POST, "/api/readings").authenticated()
                        // a newcomer (a proved phone with no account) may only make the account and see the bands
                        .requestMatchers(HttpMethod.POST, "/api/me").hasRole("NEWCOMER")
                        .requestMatchers(HttpMethod.GET, "/api/bands").authenticated()
                        .requestMatchers("/api/**").hasAnyRole("OPERATOR", "HOSPITAL", "CREW", "PATIENT")
                        .anyRequest().permitAll())
                .oauth2ResourceServer((rs) -> rs
                        .jwt((jwt) -> jwt.jwtAuthenticationConverter(roles()))
                        .authenticationEntryPoint(problems))
                .exceptionHandling((e) -> e.authenticationEntryPoint(problems).accessDeniedHandler(problems));
        return http.build();
    }

    /**
     * Reads the token's {@code role} claim ("HOSPITAL") as the Spring authority ROLE_HOSPITAL, so the person carries
     * their role like any Spring Security user.
     *
     * @return the token-to-person converter
     */
    static JwtAuthenticationConverter roles() {
        JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName("role");
        authorities.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(authorities);
        return converter;
    }

    /**
     * Refuses to start on a missing, short or well-known secret: anyone who has read the repository could sign a
     * token for the control room with it.
     *
     * @param secret         the configured secret
     * @param allowDevSecret true only in tests and local development
     */
    static void checkSecret(String secret, boolean allowDevSecret) {
        boolean weak = secret == null || secret.length() < 32 || DEV_SECRET.equals(secret) || secret.startsWith("replace-me");
        if (weak && !allowDevSecret) {
            throw new IllegalStateException("medidispatch.security.jwt-secret (MEDIDISPATCH_JWT_SECRET) must be set to a "
                    + "random value of at least 32 characters, for example from: openssl rand -hex 32");
        }
        if (secret == null || secret.length() < 32) {
            throw new IllegalStateException("medidispatch.security.jwt-secret must be at least 32 characters");
        }
    }

    /**
     * @param secret the signing secret, at least 32 characters (256 bits for HS256)
     * @return the key that signs and checks tokens
     */
    @Bean
    SecretKey jwtKey(@Value("${medidispatch.security.jwt-secret:}") String secret,
                       @Value("${medidispatch.security.allow-dev-secret:false}") boolean allowDevSecret) {
        checkSecret(secret, allowDevSecret);
        if (DEV_SECRET.equals(secret)) {
            log.warn("Logins are signed with the DEV secret (allowed by medidispatch.security.allow-dev-secret): never on a server");
        }
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    /**
     * @param key the signing key
     * @return checks a token's signature and expiry on every request
     */
    @Bean
    JwtDecoder jwtDecoder(SecretKey key) {
        return NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
    }

    /**
     * @param key the signing key
     * @return signs new tokens
     */
    @Bean
    JwtEncoder jwtEncoder(SecretKey key) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    /**
     * @param clock    the shared clock
     * @param demoCode a code that always works, or blank for none
     * @return the pending login codes
     */
    @Bean
    OtpStore otpStore(Clock clock, @Value("${medidispatch.security.demo-code}") String demoCode) {
        if (!demoCode.isBlank()) {
            log.warn("The demo login code is ON: every phone can log in with it, new numbers too");
        }
        return new OtpStore(clock, demoCode);
    }

    /**
     * @param clock the shared clock
     * @return counts login-code requests
     */
    @Bean
    CodeLimiter codeLimiter(Clock clock) {
        return new CodeLimiter(clock);
    }

    /**
     * @param perPhone   codes one number may ask for in an hour
     * @param perAddress codes one address may ask for in an hour
     * @return both limits
     */
    @Bean
    AuthController.CodeLimits codeLimits(@Value("${medidispatch.security.codes-per-phone-hour}") int perPhone,
                                         @Value("${medidispatch.security.codes-per-address-hour}") int perAddress) {
        return new AuthController.CodeLimits(perPhone, perAddress);
    }

    /**
     * Google's keys are fetched on the first Google sign-in, not at startup. Not a JwtDecoder bean on purpose: the one
     * above is for our own tokens.
     *
     * @param clientId our Google OAuth client id, or blank for no Google sign-in
     * @return checks Google's ID tokens
     */
    @Bean
    GoogleSignIn googleSignIn(@Value("${medidispatch.security.google-client-id}") String clientId) {
        if (clientId.isBlank()) {
            return new GoogleSignIn(null, null);
        }
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs").build();
        decoder.setJwtValidator(GoogleSignIn.validator(clientId));
        return new GoogleSignIn(clientId, decoder);
    }

    /** @return how codes reach phones: the log, for now */
    @Bean
    OtpSender otpSender() {
        return new LogOtpSender();
    }

    /**
     * @param operators the operators' phone numbers
     * @param service   where hospitals' and drivers' phones are read
     * @return who a phone belongs to
     */
    @Bean
    PhoneDirectory phoneDirectory(@Value("${medidispatch.security.operators}") List<String> operators,
                                  DispatchService service) {
        return new PhoneDirectory(operators, service);
    }

    /**
     * @param encoder signs tokens
     * @param clock   the shared clock
     * @param hours   how long a login lasts
     * @return makes login tokens
     */
    @Bean
    TokenIssuer tokenIssuer(JwtEncoder encoder, Clock clock, @Value("${medidispatch.security.token-hours}") int hours) {
        return new TokenIssuer(encoder, clock, Duration.ofHours(hours));
    }
}
