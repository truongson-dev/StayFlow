package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.inbound.web.mapper.ReservationWebMapper
import com.diid.stayflow.booking.adapter.outbound.configuration.ConfiguredGuestEntryLinks
import com.diid.stayflow.booking.adapter.outbound.security.SignedGuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.core.env.Environment
import java.util.Base64

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:reservation.properties")
class ReservationCredentialConfiguration {
    @Bean fun reservationGuestAccessTokens(environment: Environment): GuestAccessTokens {
        val key =
            try {
                Base64.getDecoder().decode(environment.getRequiredProperty("reservation.guest-access-key"))
            } catch (_: IllegalArgumentException) {
                error("reservation.guest-access-key must be base64")
            }
        return SignedGuestAccessTokens(key)
    }

    @Bean fun reservationGuestEntryLinks(environment: Environment): GuestEntryLinks =
        ConfiguredGuestEntryLinks(environment.getRequiredProperty("reservation.guest-app-url"))

    @Bean fun reservationWebMapper() = ReservationWebMapper()
}
