package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.logging.LoggingReservationActivationFailures
import com.diid.stayflow.booking.adapter.outbound.transaction.SpringReservationUnitOfWork
import com.diid.stayflow.booking.application.port.inbound.ActivateDueReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.CloseReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizeDueReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizePmsCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.GenerateReservationQrUseCase
import com.diid.stayflow.booking.application.port.inbound.HasActiveRoomReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ObservePmsStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationByCodeUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.RecordPmsOccupancyUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.RenderGuestDeclarationLinkUseCase
import com.diid.stayflow.booking.application.port.inbound.ReverseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.UpdateReservationExpiryUseCase
import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import com.diid.stayflow.booking.application.port.outbound.ReservationActivationFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutFailures
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationCodeGenerator
import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomRelease
import com.diid.stayflow.booking.application.port.outbound.ReservationStaffActivity
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.service.ActivateDueReservationsService
import com.diid.stayflow.booking.application.service.CloseBookingStayService
import com.diid.stayflow.booking.application.service.CloseReservationService
import com.diid.stayflow.booking.application.service.ExtendBookingStayService
import com.diid.stayflow.booking.application.service.FinalizeDueReservationsService
import com.diid.stayflow.booking.application.service.FinalizePmsCheckoutService
import com.diid.stayflow.booking.application.service.GenerateReservationQrService
import com.diid.stayflow.booking.application.service.GuestCredentialIssuer
import com.diid.stayflow.booking.application.service.HasActiveRoomReservationService
import com.diid.stayflow.booking.application.service.LockedReservationReader
import com.diid.stayflow.booking.application.service.MoveBookingStayService
import com.diid.stayflow.booking.application.service.ObservePmsStayService
import com.diid.stayflow.booking.application.service.ReadReservationAccessService
import com.diid.stayflow.booking.application.service.ReadReservationByCodeService
import com.diid.stayflow.booking.application.service.ReadReservationService
import com.diid.stayflow.booking.application.service.ReadRoomStayWindowsService
import com.diid.stayflow.booking.application.service.ReadRoomStaysService
import com.diid.stayflow.booking.application.service.RecordPmsOccupancyService
import com.diid.stayflow.booking.application.service.RegisterBookingStayService
import com.diid.stayflow.booking.application.service.RegisterReservationService
import com.diid.stayflow.booking.application.service.RenderGuestDeclarationLinkService
import com.diid.stayflow.booking.application.service.ReservationBoundary
import com.diid.stayflow.booking.application.service.ReservationCheckout
import com.diid.stayflow.booking.application.service.ReservationOccupancy
import com.diid.stayflow.booking.application.service.ReservationScopeReader
import com.diid.stayflow.booking.application.service.ReservationStays
import com.diid.stayflow.booking.application.service.ReverseBookingStayService
import com.diid.stayflow.booking.application.service.UpdateReservationExpiryService
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class ReservationApplicationConfiguration {
    @Bean fun observePmsStay(
        work: ReservationUnitOfWork,
        scopes: ReservationScopeReader,
        repository: ReservationRepository,
        stays: ReservationPmsStayRepository,
        checkout: ReservationCheckout,
        clock: Clock,
        boundary: ReservationBoundary,
    ): ObservePmsStayUseCase = ObservePmsStayService(work, scopes, repository, stays, checkout, clock, boundary)

    @Bean fun reservationCheckout(
        repository: ReservationRepository,
        rooms: ReservationRoomCheckout,
        tasks: ReservationCheckoutTasks,
        stays: ReservationPmsStayRepository,
        guests: com.diid.stayflow.booking.application.port.outbound.BookingStayGuests,
        bookings: com.diid.stayflow.booking.domain.port.outbound.BookingRepository,
        stayTasks: ReservationStayTasks,
        guestQr: com.diid.stayflow.booking.application.port.outbound.GuestQrWithdrawals,
        process: com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture,
        audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
        intents: com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents,
        metrics: com.diid.stayflow.booking.application.port.outbound.BookingStayCounter,
    ) = ReservationCheckout(repository, rooms, tasks, stays, guests, bookings, stayTasks, guestQr, process, audit, intents, metrics)

    @Bean fun reservationCheckoutFailures(): ReservationCheckoutFailures =
        com.diid.stayflow.booking.adapter.outbound.logging
            .LoggingReservationCheckoutFailures()

    @Bean fun finalizeDueReservations(
        repository: ReservationRepository,
        locked: LockedReservationReader,
        checkout: ReservationCheckout,
        work: ReservationUnitOfWork,
        clock: Clock,
        failures: ReservationCheckoutFailures,
        audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
    ): FinalizeDueReservationsUseCase = FinalizeDueReservationsService(repository, locked, checkout, work, clock, failures, audit)

    @Bean fun recordPmsOccupancy(
        work: ReservationUnitOfWork,
        scopes: ReservationScopeReader,
        repository: ReservationRepository,
        clock: Clock,
        boundary: ReservationBoundary,
    ): RecordPmsOccupancyUseCase = RecordPmsOccupancyService(work, scopes, repository, clock, boundary)

    @Bean fun finalizePmsCheckout(
        work: ReservationUnitOfWork,
        scopes: ReservationScopeReader,
        checkout: ReservationCheckout,
        clock: Clock,
        boundary: ReservationBoundary,
    ): FinalizePmsCheckoutUseCase = FinalizePmsCheckoutService(work, scopes, checkout, clock, boundary)

    @Bean fun reservationCodeGenerator(): ReservationCodeGenerator =
        com.diid.stayflow.booking.adapter.outbound.security
            .SecureReservationCodeGenerator()

    @Bean fun reservationUnitOfWork(manager: PlatformTransactionManager): ReservationUnitOfWork = SpringReservationUnitOfWork(manager)

    @Bean fun reservationOccupancy(
        rooms: ReservationRoomOccupancy,
        repository: ReservationRepository,
        stays: ReservationPmsStayRepository,
    ) = ReservationOccupancy(rooms, repository, stays)

    @Bean fun reservationActivationFailures(): ReservationActivationFailures = LoggingReservationActivationFailures()

    @Bean fun activateDueReservations(
        repository: ReservationRepository,
        rooms: ReservationRoomOccupancy,
        locked: LockedReservationReader,
        occupancy: ReservationOccupancy,
        work: ReservationUnitOfWork,
        clock: Clock,
        failures: ReservationActivationFailures,
        audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
    ): ActivateDueReservationsUseCase = ActivateDueReservationsService(repository, rooms, locked, occupancy, work, clock, failures, audit)

    @Bean fun reservationPolicy() = ReservationPolicy()

    @Bean fun reservationBoundary() = ReservationBoundary()

    @Bean fun reservationScopes(
        properties: ReservationProperty,
        policy: ReservationPolicy,
    ) = ReservationScopeReader(properties, policy)

    @Bean fun lockedReservationReader(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
    ) = LockedReservationReader(repository, scopes)

    @Bean fun guestCredentialIssuer(
        tokens: GuestAccessTokens,
        links: GuestEntryLinks,
        bookings: ReservationBookings,
    ) = GuestCredentialIssuer(tokens, links, bookings)

    @Bean fun readReservationAccess(
        repository: ReservationRepository,
        bookings: ReservationBookings,
        admissions: com.diid.stayflow.booking.domain.port.outbound.BookingRepository,
        clock: Clock,
    ): ReadReservationAccessUseCase = ReadReservationAccessService(repository, bookings, admissions, clock)

    @Bean fun renderGuestDeclarationLink(
        qr: GuestEntryLinks,
        boundary: ReservationBoundary,
    ): RenderGuestDeclarationLinkUseCase = RenderGuestDeclarationLinkService(qr, boundary)

    @Bean fun hasActiveRoomReservation(repository: ReservationRepository): HasActiveRoomReservationUseCase =
        HasActiveRoomReservationService(repository)

    @Bean fun reservationStays(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
        locked: LockedReservationReader,
        credentials: GuestCredentialIssuer,
        policy: ReservationPolicy,
        occupancy: ReservationOccupancy,
        checkout: ReservationCheckout,
        codes: ReservationCodeGenerator,
        bookings: ReservationBookings,
        tasks: ReservationStayTasks,
    ) = ReservationStays(repository, scopes, locked, credentials, policy, occupancy, checkout, codes, bookings, tasks)

    @Bean fun registerReservation(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
        authorization: ReservationAuthorization,
        activity: ReservationStaffActivity,
    ): RegisterReservationUseCase = RegisterReservationService(stays, work, boundary, clock, authorization, activity)

    @Bean fun closeReservation(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
        authorization: ReservationAuthorization,
        activity: ReservationStaffActivity,
    ): CloseReservationUseCase = CloseReservationService(stays, work, boundary, clock, authorization, activity)

    @Bean fun readRoomStayWindows(
        repository: ReservationRepository,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
    ): ReadRoomStayWindowsUseCase = ReadRoomStayWindowsService(repository, work, boundary)

    @Bean fun registerBookingStay(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): RegisterBookingStayUseCase = RegisterBookingStayService(stays, work, boundary, clock)

    @Bean fun closeBookingStay(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): CloseBookingStayUseCase = CloseBookingStayService(stays, work, boundary, clock)

    @Bean fun extendBookingStay(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): ExtendBookingStayUseCase = ExtendBookingStayService(stays, work, boundary, clock)

    @Bean fun moveBookingStay(
        stays: ReservationStays,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): MoveBookingStayUseCase = MoveBookingStayService(stays, work, boundary, clock)

    @Bean fun reverseBookingStay(
        locked: LockedReservationReader,
        repository: ReservationRepository,
        checkout: ReservationCheckout,
        rooms: ReservationRoomRelease,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): ReverseBookingStayUseCase = ReverseBookingStayService(locked, repository, checkout, rooms, work, boundary, clock)

    @Bean fun readRoomStays(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
        authorization: ReservationAuthorization,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
    ): ReadRoomStaysUseCase = ReadRoomStaysService(repository, scopes, authorization, work, boundary, clock)

    @Bean fun readReservation(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
        authorization: ReservationAuthorization,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
    ): ReadReservationUseCase = ReadReservationService(repository, scopes, authorization, work, boundary)

    @Bean fun readReservationByCode(
        repository: ReservationRepository,
        scopes: ReservationScopeReader,
        authorization: ReservationAuthorization,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
    ): ReadReservationByCodeUseCase = ReadReservationByCodeService(repository, scopes, authorization, work, boundary)

    @Bean fun updateReservationExpiry(
        stays: ReservationStays,
        authorization: ReservationAuthorization,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
        activity: ReservationStaffActivity,
        locked: LockedReservationReader,
    ): UpdateReservationExpiryUseCase = UpdateReservationExpiryService(stays, authorization, work, boundary, clock, activity, locked)

    @Bean fun generateReservationQr(
        locked: LockedReservationReader,
        authorization: ReservationAuthorization,
        credentials: GuestCredentialIssuer,
        work: ReservationUnitOfWork,
        boundary: ReservationBoundary,
        clock: Clock,
        activity: ReservationStaffActivity,
    ): GenerateReservationQrUseCase = GenerateReservationQrService(locked, authorization, credentials, work, boundary, clock, activity)
}
