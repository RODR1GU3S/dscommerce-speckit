package com.rodr1gu3s.ecommerce.config;

import com.rodr1gu3s.ecommerce.security.AdminAccessDeniedHandler;
import com.rodr1gu3s.ecommerce.security.AdminAuthenticationEntryPoint;
import com.rodr1gu3s.ecommerce.security.OrderAccessDeniedHandler;
import com.rodr1gu3s.ecommerce.security.OrderAuthenticationEntryPoint;
import com.rodr1gu3s.ecommerce.security.OrderJwtAuthenticationConverter;
import com.rodr1gu3s.ecommerce.security.OwnOrderQueryAccessDeniedHandler;
import com.rodr1gu3s.ecommerce.security.OwnOrderQueryAuthenticationEntryPoint;
import com.rodr1gu3s.ecommerce.security.OwnOrderQueryJwtAuthenticationConverter;
import com.rodr1gu3s.ecommerce.security.PaymentAccessDeniedHandler;
import com.rodr1gu3s.ecommerce.security.PaymentAuthenticationEntryPoint;
import com.rodr1gu3s.ecommerce.services.AuthenticatedAccountService;
import com.rodr1gu3s.ecommerce.services.OwnOrderQueryAccessService;
import com.rodr1gu3s.ecommerce.services.PaymentAccessService;
import com.rodr1gu3s.ecommerce.services.exceptions.OrderAccountResolutionException;
import com.rodr1gu3s.ecommerce.services.exceptions.PaymentRegistrationException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;

import java.time.Clock;
import java.util.List;

@Configuration
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public OrderJwtAuthenticationConverter orderJwtAuthenticationConverter(AuthenticatedAccountService accounts,
                                                                          Clock clock) {
        return new OrderJwtAuthenticationConverter(accounts, clock);
    }

    @Bean
    public OwnOrderQueryJwtAuthenticationConverter ownOrderQueryJwtAuthenticationConverter(
            OrderJwtAuthenticationConverter converter, OwnOrderQueryAccessService access) {
        return new OwnOrderQueryJwtAuthenticationConverter(converter, access);
    }

    @Bean
    @Order(-1)
    public SecurityFilterChain paymentSecurityFilterChain(HttpSecurity http, JwtDecoder decoder,
                                                          OrderJwtAuthenticationConverter converter,
                                                          PaymentAccessService access, ObjectMapper mapper) throws Exception {
        var entryPoint = new PaymentAuthenticationEntryPoint(mapper);
        var deniedHandler = new PaymentAccessDeniedHandler(mapper);
        http
                .securityMatcher(new AntPathRequestMatcher("/admin/orders/*/payments"))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers.frameOptions(frameOptions -> frameOptions.sameOrigin()))
                .authorizeHttpRequests(authorize -> authorize.anyRequest().hasRole("ADMIN"))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler))
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler)
                        .jwt(jwt -> jwt.decoder(decoder).jwtAuthenticationConverter(token -> {
                            try {
                                var authentication = converter.convert(token);
                                access.requireAdmin(authentication);
                                // The scalar guard is authoritative, even if the converter saw an older roles collection.
                                return UsernamePasswordAuthenticationToken.authenticated(authentication.getPrincipal(), null,
                                        List.of(new SimpleGrantedAuthority("ROLE_ADMIN")));
                            } catch (OrderAccountResolutionException failure) {
                                throw new OAuth2AuthenticationException(new OAuth2Error("server_error"),
                                        "Payment registration could not be completed", failure);
                            } catch (PaymentRegistrationException failure) {
                                var code = switch (failure.getReason()) {
                                    case UNAUTHENTICATED -> "invalid_token";
                                    case FORBIDDEN -> "insufficient_scope";
                                    default -> "server_error";
                                };
                                throw new OAuth2AuthenticationException(new OAuth2Error(code),
                                        "Payment access could not be completed", failure);
                            }
                        })));
        return http.build();
    }

    @Bean
    @Order(0)
    public SecurityFilterChain ownOrderQuerySecurityFilterChain(HttpSecurity http, JwtDecoder decoder,
                                                               OwnOrderQueryJwtAuthenticationConverter converter,
                                                               ObjectMapper mapper) throws Exception {
        var entryPoint = new OwnOrderQueryAuthenticationEntryPoint(mapper);
        var deniedHandler = new OwnOrderQueryAccessDeniedHandler(mapper);
        http
                .securityMatcher(new OrRequestMatcher(
                        new AntPathRequestMatcher("/orders", "GET"),
                        new AntPathRequestMatcher("/orders", "HEAD"),
                        new AntPathRequestMatcher("/orders/*", "GET"),
                        new AntPathRequestMatcher("/orders/*", "HEAD")))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(frameOptions -> frameOptions.sameOrigin()))
                .authorizeHttpRequests(authorize -> authorize
                        .anyRequest().hasAnyRole("CLIENT", "ADMIN"))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler))
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler)
                        .jwt(jwt -> jwt.decoder(decoder).jwtAuthenticationConverter(token -> {
                            try {
                                return converter.convert(token);
                            } catch (OrderAccountResolutionException failure) {
                                throw new OAuth2AuthenticationException(new OAuth2Error("server_error"),
                                        "Order query could not be completed", failure);
                            } catch (AccessDeniedException failure) {
                                // Conversion runs before ExceptionTranslationFilter: preserve its 403 category
                                // through the Bearer filter's authentication failure entry point.
                                throw new OAuth2AuthenticationException(new OAuth2Error("insufficient_scope"),
                                        "Order query not permitted", failure);
                            }
                        })));
        return http.build();
    }

    @Bean
    @Order(1)
    public SecurityFilterChain orderSecurityFilterChain(HttpSecurity http, JwtDecoder decoder,
                                                       OrderJwtAuthenticationConverter converter,
                                                       ObjectMapper mapper) throws Exception {
        var entryPoint = new OrderAuthenticationEntryPoint(mapper);
        var deniedHandler = new OrderAccessDeniedHandler(mapper);
        http
                .securityMatcher(new AntPathRequestMatcher("/orders", "POST"))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(frameOptions -> frameOptions.sameOrigin()))
                .authorizeHttpRequests(authorize -> authorize
                        .anyRequest().hasAnyRole("CLIENT", "ADMIN"))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler))
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler)
                        .jwt(jwt -> jwt.decoder(decoder).jwtAuthenticationConverter(token -> {
                            try {
                                return converter.convert(token);
                            } catch (OrderAccountResolutionException failure) {
                                // Keep the internal failure distinct while routing it to the filter entry point.
                                throw new OAuth2AuthenticationException(new OAuth2Error("server_error"),
                                        "Order registration could not be completed", failure);
                            }
                        })));
        return http.build();
    }

    @Bean
    @Order(2)
    public SecurityFilterChain adminProductSecurityFilterChain(HttpSecurity http, JwtDecoder decoder,
                                                              OrderJwtAuthenticationConverter converter,
                                                              ObjectMapper mapper) throws Exception {
        var entryPoint = new AdminAuthenticationEntryPoint(mapper);
        var deniedHandler = new AdminAccessDeniedHandler(mapper);
        http
                .securityMatcher(new AntPathRequestMatcher("/admin/**"))
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(frameOptions -> frameOptions.sameOrigin()))
                .authorizeHttpRequests(authorize -> authorize
                        .anyRequest().hasRole("ADMIN"))
                .exceptionHandling(exceptions -> exceptions
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler))
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler)
                        .jwt(jwt -> jwt.decoder(decoder).jwtAuthenticationConverter(token -> {
                            try {
                                return converter.convert(token);
                            } catch (OrderAccountResolutionException failure) {
                                // Preserve internal lookup failures for the administrative entry point.
                                throw new OAuth2AuthenticationException(new OAuth2Error("server_error"),
                                        "Product maintenance could not be completed", failure);
                            }
                        })));
        return http.build();
    }

    @Bean
    @Order(3)
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> headers
                        .frameOptions(frameOptions -> frameOptions.sameOrigin()))
                .authorizeHttpRequests(authorize -> authorize
                        .anyRequest().permitAll());

        return http.build();
    }
}
