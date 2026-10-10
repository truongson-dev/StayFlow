package com.diid.stayflow.guest.infrastructure.config

import com.diid.stayflow.guest.application.port.inbound.ReadReservationOccupantsUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.ReadReservationOccupantsService
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ReservationOccupantsConfiguration {
    @Bean fun readReservationOccupants(
        work: GuestUnitOfWork,
        identities: GuestIdentityRepository,
        protection: PersonalDataProtection,
        boundary: GuestBoundary,
    ): ReadReservationOccupantsUseCase = ReadReservationOccupantsService(work, identities, protection, boundary)
}
