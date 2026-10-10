package com.diid.stayflow.billing.infrastructure.config

import com.diid.stayflow.billing.application.port.inbound.RequireOpenBookingFolioUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingPendingServices
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.service.BillingAccess
import com.diid.stayflow.billing.application.service.BookingChargeScopes
import com.diid.stayflow.billing.application.service.FolioClosure
import com.diid.stayflow.billing.application.service.RequireOpenBookingFolioService
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class FolioClosureConfiguration {
    @Bean fun folioClosure(
        members: ReservationFolioRepository,
        stays: BillingStays,
        services: BillingPendingServices,
    ) = FolioClosure(members, stays, services)

    @Bean fun bookingChargeScopes(stays: BillingStays) = BookingChargeScopes(stays)

    @Bean fun requireOpenBookingFolio(
        work: BillingUnitOfWork,
        access: BillingAccess,
        folios: FolioRepository,
        bookings: BillingBookings,
    ): RequireOpenBookingFolioUseCase = RequireOpenBookingFolioService(work, access, folios, bookings)
}
