package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkFilter
import com.diid.stayflow.authentication.adapter.inbound.web.security.AdminNetworkMarker
import com.diid.stayflow.authentication.adapter.inbound.web.security.GuestDeviceCookiePolicy
import com.diid.stayflow.authentication.adapter.inbound.web.security.GuestDeviceSessionFilter
import com.diid.stayflow.authentication.adapter.inbound.web.security.IdentityAccessTokenFilter
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase
import com.diid.stayflow.shared.infrastructure.metrics.RequestActivity
import com.diid.stayflow.shared.infrastructure.metrics.RequestActivityFilter
import jakarta.servlet.DispatcherType
import org.springframework.beans.factory.ObjectProvider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.annotation.Order
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter
import org.springframework.security.web.firewall.RequestRejectedHandler
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher
import org.springframework.security.web.util.matcher.RequestMatcher

/**
 * Uses stateless Bearer authentication and explicit route rules; other endpoints are denied by default.
 * GET under /internal/analytic is unauthenticated and must only be reachable inside the service network.
 * DiFlow's bottleneck alerts carry a service token, not an identity; their use case verifies it.
 * Release pipelines publish the shipped app build with their own token, verified by the Configuration use case.
 * The Admin account and the Admin console inbox are reachable only from the private admin network (see [AdminNetworkFilter]).
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSecurity
class ApiSecurityConfiguration {
    @Bean
    @Order(1)
    fun liveKitWebhookSecurity(http: HttpSecurity): SecurityFilterChain =
        http
            .securityMatcher("/api/communication/livekit/webhook")
            .csrf { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .authorizeHttpRequests { it.anyRequest().permitAll() }
            .build()

    @Bean
    @Order(2)
    fun bottleneckAlertSecurity(http: HttpSecurity): SecurityFilterChain =
        http
            .securityMatcher("/internal/analytic/bottleneck-alerts")
            .csrf { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .authorizeHttpRequests {
                it
                    .requestMatchers(
                        org.springframework.http.HttpMethod.POST,
                        "/internal/analytic/bottleneck-alerts",
                    ).permitAll()
                    .anyRequest()
                    .denyAll()
            }.build()

    @Bean
    @Order(3)
    fun appReleasePublicationSecurity(http: HttpSecurity): SecurityFilterChain =
        http
            .securityMatcher("/api/configuration/app-updates/releases/*")
            .csrf { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .authorizeHttpRequests {
                it
                    .requestMatchers(org.springframework.http.HttpMethod.PUT, "/api/configuration/app-updates/releases/*")
                    .permitAll()
                    .anyRequest()
                    .denyAll()
            }.build()

    @Bean
    @Order(4)
    fun identitySecurityFilterChain(
        http: HttpSecurity,
        authenticate: AuthenticateAccessUseCase,
        guestDevice: AuthenticateGuestDeviceSessionUseCase,
        guestCookies: GuestDeviceCookiePolicy,
        adminNetwork: AdminNetworkMarker,
        activity: ObjectProvider<RequestActivity>,
    ): SecurityFilterChain {
        http
            .csrf { it.disable() }
            .sessionManagement { it.sessionCreationPolicy(SessionCreationPolicy.STATELESS) }
            .authorizeHttpRequests {
                it
                    // The original request was already authorized; its error forward must keep the real status
                    // (404, 405, 500 …) instead of being denied as anonymous and turned into 401. The same holds for
                    // the ASYNC dispatch that completes an SSE stream: the Bearer filter runs once per request, so
                    // without this a stream ending before its first event (DiFlow off or lost) answered 401
                    // (R7-android-02). INCLUDE is the same container error page: when a failure escapes a response that is
                    // already committed (an SSE stream after its first event) Tomcat cannot forward to /error, so it includes
                    // it, and that dispatch carries no Bearer principal either. Denying it only added an
                    // AuthorizationDeniedException and "response is already committed" on top of the real failure. The
                    // application never includes a resource itself, and a client cannot start an INCLUDE dispatch.
                    .dispatcherTypeMatchers(DispatcherType.ERROR, DispatcherType.ASYNC, DispatcherType.INCLUDE)
                    .permitAll()
                    .requestMatchers(GuestDeviceCookiePolicy.PATH)
                    .permitAll()
                    .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/configuration/app-updates/public/*")
                    .permitAll()
                    .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/subscriptions/public/prices")
                    .permitAll()
                    // Website visitors register for a free trial before they have any account.
                    .requestMatchers(org.springframework.http.HttpMethod.POST, "/api/support/trial-requests")
                    .permitAll()
                    // Mail clients load the Support mail logo and icons (trial-request and hotel-ticket mail) without any session.
                    .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/support/mail/*.png")
                    .permitAll()
                    // Mail clients load the verification mail logo without any session.
                    .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/authentication/mail/stayflow-logo.png")
                    .permitAll()
                    // PWA guests self-declare before any account exists; the X-Group-Token header names their group.
                    .requestMatchers("/api/guest/public/accommodations/**")
                    .permitAll()
                    // Apps report their own failures as counts only, also before anyone is signed in; the endpoint limits and checks the caller.
                    .requestMatchers(CLIENT_ERROR_REPORT)
                    .permitAll()
                    // Service-to-service reads for DiFlow; infrastructure keeps /internal/** off the internet.
                    .requestMatchers(org.springframework.http.HttpMethod.GET, "/internal/analytic/**")
                    .permitAll()
                    .requestMatchers(
                        "/api/agency/**",
                        "/api/subscriptions/**",
                        "/api/analytic/**",
                        "/api/audit/accommodations/**",
                        "/api/support/**",
                        "/api/authentication/password",
                        "/api/authentication/owners/**",
                        "/api/authentication/me",
                        "/api/authentication/me/onboarding/**",
                        "/api/authentication/sign-out",
                        "/api/configuration/**",
                        "/api/finance/**",
                        "/api/guest/accommodations/**",
                        "/api/billing/**",
                        "/api/booking/**",
                        "/api/inventory/**",
                        "/api/einvoice/**",
                        "/api/reporting/**",
                        "/api/dataimport/**",
                        "/api/ai/**",
                        "/api/authorization/**",
                        "/api/pricing/**",
                        "/api/property/**",
                        "/api/pms-automation/**",
                        "/api/staff/**",
                        "/api/task/**",
                        "/api/communication/accommodations/**",
                        "/api/communication/agency",
                        "/api/communication/agency/**",
                        "/api/notification/accommodations/**",
                        ADMIN_ONLY_PATH,
                        "/api/notification/agency/**",
                        "/api/notification/guest-web-push/**",
                    ).authenticated()
                    .requestMatchers(
                        "/api/communication/livekit/webhook",
                        "/api/authentication/email-verification/request",
                        "/api/authentication/email-verification/verify",
                        "/api/authentication/otp/request",
                        "/api/authentication/console/accounts/resolve",
                        "/api/authentication/otp/verify",
                        "/api/authentication/forgot-password",
                        "/api/authentication/reset-password",
                        "/api/authentication/reset-password-by-link",
                        "/api/authentication/refresh",
                    ).permitAll()
                    .anyRequest()
                    .denyAll()
            }.exceptionHandling { errors ->
                errors.authenticationEntryPoint { _, response, _ -> IdentityAccessTokenFilter.unauthorized(response) }
                errors.accessDeniedHandler { _, response, _ -> response.status = 403 }
            }.addFilterBefore(
                IdentityAccessTokenFilter(authenticate, CLIENT_ERROR_REPORT),
                UsernamePasswordAuthenticationFilter::class.java,
            ).addFilterAfter(
                GuestDeviceSessionFilter(guestDevice, guestCookies),
                IdentityAccessTokenFilter::class.java,
            ).addFilterBefore(AdminNetworkFilter(adminNetwork, listOf(ADMIN_ONLY_PATH)), IdentityAccessTokenFilter::class.java)
        // Counts who is online and which hotels are active, from the principals the filters above have just proven.
        activity.ifAvailable?.let {
            http.addFilterAfter(RequestActivityFilter(it, MetricsConfiguration::activityActor), GuestDeviceSessionFilter::class.java)
        }
        return http.build()
    }

    /**
     * The firewall rejects a path that is not normalized, such as `//` left by an empty id, before any route or advice
     * runs; answer it like an unknown route instead of Spring's default error body.
     */
    @Bean
    fun requestRejectedHandler() =
        RequestRejectedHandler { _, response, _ ->
            response.status = 404
            response.contentType = "application/json"
            response.writer.write("{\"code\":\"NOT_FOUND\",\"message\":\"No API route matches the request\"}")
        }

    private companion object {
        /**
         * The client-error report: public, and counted even when the caller still sends a token that no longer verifies
         * (an expired session is exactly when an app has errors to report), so that token is ignored on this route only.
         */
        val CLIENT_ERROR_REPORT: RequestMatcher =
            PathPatternRequestMatcher.withDefaults().matcher(org.springframework.http.HttpMethod.POST, "/api/telemetry/client-errors")

        /** Routes of the Admin console only: outside the admin network they answer 404 like an unknown route. */
        const val ADMIN_ONLY_PATH = "/api/notification/admin/**"
    }
}
