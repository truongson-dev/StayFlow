package com.diid.stayflow.shared.bootstrap.config

import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.web.SecurityFilterChain

/**
 * The management server shares the application's security chains, so without this chain the identity chain would answer
 * its readiness probe with 401. Only the `health` endpoint (readiness included) and the `prometheus` scrape are open,
 * without a token: health carries no detail, and the scrape carries counts and timings with no personal data. Both run
 * on the management port, which the public edge never routes and only the monitoring host can reach. The endpoint
 * matcher only applies to that port, so the application port keeps denying every `/actuator` path.
 */
@Configuration(proxyBeanMethods = false)
class ManagementSecurityConfiguration {
    @Bean
    @Order(Ordered.HIGHEST_PRECEDENCE)
    fun managementSecurity(http: HttpSecurity): SecurityFilterChain =
        http
            .securityMatcher(EndpointRequest.toAnyEndpoint())
            .csrf { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .authorizeHttpRequests {
                it
                    .requestMatchers(EndpointRequest.to("health", "prometheus"))
                    .permitAll()
                    .anyRequest()
                    .denyAll()
            }.build()
}
