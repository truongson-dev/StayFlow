package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcManagedReservationRepository
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcReservationReceptionRequests
import com.diid.stayflow.booking.application.port.inbound.ReceiveReservationUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionGuests
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionRequests
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.BookingDesk
import com.diid.stayflow.booking.application.service.CheckoutGuards
import com.diid.stayflow.booking.application.service.CheckoutReservationService
import com.diid.stayflow.booking.application.service.GuestCredentialIssuer
import com.diid.stayflow.booking.application.service.ManagedReservationDesk
import com.diid.stayflow.booking.application.service.ReceiveReservationService
import com.diid.stayflow.booking.application.service.ReservationCheckoutFlow
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.application.service.ReservationStays
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class ManagedReservationConfiguration {
    @Bean fun managedReservationDesk(
        reservations: ManagedReservationRepository,
        accessStays: ReservationRepository,
        checker: RoomAvailabilityChecker,
        scopes: ReservationScopeReader,
        billing: ReservationBilling,
        bookings: BookingRepository,
        bookingDesk: BookingDesk,
        audit: BookingAudit,
    ) = ManagedReservationDesk(reservations, accessStays, checker, scopes, billing, bookings, bookingDesk, audit)

    @Bean fun checkoutReservation(
        work: BookingUnitOfWork,
        access: BookingAccess,
        desk: ManagedReservationDesk,
        reservations: ManagedReservationRepository,
        stays: ReservationStays,
        inspections: BookingInspections,
        guards: CheckoutGuards,
        surcharges: BookingSurcharges,
        pricing: BookingPricing,
        billing: ReservationBilling,
        flow: ReservationCheckoutFlow,
        invoices: ReservationCheckoutInvoices,
        bookings: BookingRepository,
        bookingDesk: BookingDesk,
        guests: BookingStayGuests,
    ): CheckoutReservationService =
        CheckoutReservationService(
            work,
            access,
            desk,
            reservations,
            stays,
            inspections,
            guards,
            surcharges,
            pricing,
            billing,
            flow,
            invoices,
            bookings,
            bookingDesk,
            guests,
        )

    @Bean fun reservationReceptionRequests(jdbc: JdbcTemplate): ReservationReceptionRequests = JdbcReservationReceptionRequests(jdbc)

    @Bean fun managedReservationRepository(jdbc: JdbcTemplate): ManagedReservationRepository = JdbcManagedReservationRepository(jdbc)

    @Bean fun receiveReservation(
        work: BookingUnitOfWork,
        access: BookingAccess,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        pricing: BookingPricing,
        guests: BookingStayGuests,
        reception: ReservationReceptionGuests,
        stays: ReservationStays,
        reservations: ManagedReservationRepository,
        billing: ReservationBilling,
        requests: ReservationReceptionRequests,
        locks: BookingLocks,
        accessStays: ReservationRepository,
        credentials: GuestCredentialIssuer,
        audit: BookingAudit,
        surcharges: BookingSurcharges,
        process: BookingProcessCapture,
        guestQr: GuestQrNotifier,
        metrics: BookingStayCounter,
    ): ReceiveReservationUseCase =
        ReceiveReservationService(
            work,
            access,
            checker,
            catalog,
            pricing,
            guests,
            reception,
            stays,
            reservations,
            billing,
            requests,
            locks,
            accessStays,
            credentials,
            audit,
            surcharges,
            process,
            guestQr,
            metrics,
        )
}
