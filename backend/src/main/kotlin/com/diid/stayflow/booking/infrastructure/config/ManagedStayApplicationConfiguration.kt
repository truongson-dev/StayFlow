package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcReservationCheckoutIntents
import com.diid.stayflow.booking.application.port.inbound.LockStayOperationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationContextUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.LockStayOperationsService
import com.diid.stayflow.booking.application.service.ManageReservationService
import com.diid.stayflow.booking.application.service.ManagedCheckoutStages
import com.diid.stayflow.booking.application.service.ManagedReservationDesk
import com.diid.stayflow.booking.application.service.ManagedReservationViews
import com.diid.stayflow.booking.application.service.ReadManagedReservationsService
import com.diid.stayflow.booking.application.service.ReadReservationContextService
import com.diid.stayflow.booking.application.service.ReservationCheckoutFlow
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.application.service.ReservationStays
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate

@Configuration(proxyBeanMethods = false)
class ManagedStayApplicationConfiguration {
    @Bean fun managedCheckoutStages(
        bookings: BookingRepository,
        intents: ReservationCheckoutIntents,
        inspections: BookingInspections,
        billing: ReservationBilling,
    ) = ManagedCheckoutStages(bookings, intents, inspections, billing)

    @Bean fun readReservationContext(access: BookingAccess): ReadReservationContextUseCase = ReadReservationContextService(access)

    @Bean fun lockStayOperations(
        bookings: BookingRepository,
        reservations: ReservationRepository,
        checker: RoomAvailabilityChecker,
        scopes: ReservationScopeReader,
        catalog: BookingRoomCatalog,
    ): LockStayOperationsUseCase = LockStayOperationsService(bookings, reservations, checker, scopes, catalog)

    @Bean fun reservationCheckoutIntents(jdbc: JdbcTemplate): ReservationCheckoutIntents = JdbcReservationCheckoutIntents(jdbc)

    @Bean fun managedReservationViews(
        reservations: ManagedReservationRepository,
        catalog: BookingRoomCatalog,
        occupants: ReservationOccupants,
        access: BookingAccess,
        checkout: ManagedCheckoutStages,
    ) = ManagedReservationViews(reservations, catalog, occupants, access, checkout)

    @Bean fun readManagedReservations(
        work: BookingUnitOfWork,
        access: BookingAccess,
        repository: ManagedReservationRepository,
        views: ManagedReservationViews,
    ) = ReadManagedReservationsService(work, access, repository, views)

    @Bean fun manageReservations(
        work: BookingUnitOfWork,
        access: BookingAccess,
        desk: ManagedReservationDesk,
        stays: ReservationStays,
        repository: ManagedReservationRepository,
        intents: ReservationCheckoutIntents,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        pricing: BookingPricing,
        people: ReservationOccupants,
        views: ManagedReservationViews,
    ) = ManageReservationService(work, access, desk, stays, repository, intents, checker, catalog, pricing, people, views)

    @Bean fun reservationCheckoutFlow(
        work: BookingUnitOfWork,
        access: BookingAccess,
        desk: ManagedReservationDesk,
        repository: ManagedReservationRepository,
        intents: ReservationCheckoutIntents,
        inspections: BookingInspections,
        billing: ReservationBilling,
        process: BookingProcessCapture,
        chat: ReadCheckoutChatUseCase,
        bookings: com.diid.stayflow.booking.domain.port.outbound.BookingRepository,
        roomInspection: com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection,
    ) = ReservationCheckoutFlow(
        work,
        access,
        desk,
        repository,
        intents,
        inspections,
        billing,
        process,
        chat,
        bookings,
        roomInspection,
    )
}
