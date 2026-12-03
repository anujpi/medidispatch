package com.medidispatch.service.auth;

import com.medidispatch.service.DispatchService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.List;

/**
 * The login rules (SEC1): every /api call needs a valid token, except /api/auth/**. Stateless: no server session
 * and no cookie, so CSRF protection (which guards cookies) is off; each request carries
 * {@code Authorization: Bearer <token>}. A missing, broken or expired token is a 401. What each role may do comes
 * in SEC2.
 */
@Configuration
@EnableWebSecurity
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
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        http
                .csrf((csrf) -> csrf.disable())
                .sessionManagement((s) -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests((auth) -> auth
                        .requestMatchers("/api/auth/**").permitAll()
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll())
                .oauth2ResourceServer((rs) -> rs.jwt((jwt) -> { }))
                .exceptionHandling((e) -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)));
        return http.build();
    }

    /**
     * @param secret the signing secret, at least 32 characters (256 bits for HS256)
     * @return the key that signs and checks tokens
     */
    @Bean
    SecretKey jwtKey(@Value("${medidispatch.security.jwt-secret}") String secret) {
        if (secret.length() < 32) {
            throw new IllegalStateException("medidispatch.security.jwt-secret must be at least 32 characters");
        }
        if (DEV_SECRET.equals(secret)) {
            log.warn("Logins are signed with the DEV secret: set MEDIDISPATCH_JWT_SECRET for anything but a laptop");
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
            log.warn("The demo login code is ON: every registered phone can log in with it");
        }
        return new OtpStore(clock, demoCode);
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
