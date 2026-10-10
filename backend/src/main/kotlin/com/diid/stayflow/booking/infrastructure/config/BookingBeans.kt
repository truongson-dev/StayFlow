package com.diid.stayflow.booking.infrastructure.config

import com.diid.stayflow.booking.adapter.outbound.email.EmailBookingGuestMail
import com.diid.stayflow.booking.adapter.outbound.logging.LoggingBookingGuestNoticeFailures
import com.diid.stayflow.booking.adapter.outbound.logging.LoggingBookingJobFailures
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingCreationRequests
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingForBillingReader
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingHousekeepingCandidates
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingLocks
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcBookingRepository
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcGuestBookingReferenceReader
import com.diid.stayflow.booking.adapter.outbound.persistence.JdbcProcessSubjectReader
import com.diid.stayflow.booking.adapter.outbound.transaction.SpringBookingUnitOfWork
import com.diid.stayflow.booking.application.port.inbound.AcceptCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.port.inbound.CancelBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.CancelCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckInRoomsUseCase
import com.diid.stayflow.booking.application.port.inbound.CheckOutRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ConfirmBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ConfirmPaidHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.CreateBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.CreateWalkInBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ExpireHoldBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.FinalizeCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.InitiateCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.LockStayHousekeepingUseCase
import com.diid.stayflow.booking.application.port.inbound.ManageCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkCheckoutInvoicePrintedUseCase
import com.diid.stayflow.booking.application.port.inbound.MarkNoShowBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadAvailabilityUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadEarlyCheckInUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadGuestBookingReferencesUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadOccupancyFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadProcessSubjectUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadTapeChartUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadUnassignedRoomsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReceiveWalkInUseCase
import com.diid.stayflow.booking.application.port.inbound.RecordCheckoutChargesUseCase
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingRoomUseCase
import com.diid.stayflow.booking.application.port.inbound.ReinstateBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.RequestGuestCheckoutUseCase
import com.diid.stayflow.booking.application.port.inbound.ReturnCheckoutKeyUseCase
import com.diid.stayflow.booking.application.port.inbound.ReverseCheckInUseCase
import com.diid.stayflow.booking.application.port.inbound.ScheduleStayoverHousekeepingUseCase
import com.diid.stayflow.booking.application.port.inbound.SkipCheckoutInspectionUseCase
import com.diid.stayflow.booking.application.port.inbound.UpdateBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAccommodations
import com.diid.stayflow.booking.application.port.outbound.BookingActiveStaff
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRequests
import com.diid.stayflow.booking.application.port.outbound.BookingEinvoices
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingForBillingReader
import com.diid.stayflow.booking.application.port.outbound.BookingGuestCash
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.booking.application.port.outbound.BookingGuestMail
import com.diid.stayflow.booking.application.port.outbound.BookingGuestNoticeFailures
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingCandidates
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingTasks
import com.diid.stayflow.booking.application.port.outbound.BookingIdentity
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingJobFailures
import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingOnShiftStaff
import com.diid.stayflow.booking.application.port.outbound.BookingOpenOrders
import com.diid.stayflow.booking.application.port.outbound.BookingPermissionHolders
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutInvoiceDrafts
import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotifier
import com.diid.stayflow.booking.application.port.outbound.GuestBookingReferenceReader
import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.booking.application.port.outbound.ProcessSubjectReader
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.service.AcceptCheckoutInspectionService
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.BookingDesk
import com.diid.stayflow.booking.application.service.BookingEditPreparation
import com.diid.stayflow.booking.application.service.BookingGuestNotices
import com.diid.stayflow.booking.application.service.BookingJobRunner
import com.diid.stayflow.booking.application.service.BookingJournal
import com.diid.stayflow.booking.application.service.BookingViews
import com.diid.stayflow.booking.application.service.CancelBookingService
import com.diid.stayflow.booking.application.service.CancelCheckoutService
import com.diid.stayflow.booking.application.service.CheckInRoomService
import com.diid.stayflow.booking.application.service.CheckOutRoomService
import com.diid.stayflow.booking.application.service.CheckoutFlow
import com.diid.stayflow.booking.application.service.CheckoutGuards
import com.diid.stayflow.booking.application.service.ConfirmBookingService
import com.diid.stayflow.booking.application.service.ConfirmPaidHoldService
import com.diid.stayflow.booking.application.service.CreateBookingService
import com.diid.stayflow.booking.application.service.CreateWalkInBookingService
import com.diid.stayflow.booking.application.service.ExpireHoldBookingsService
import com.diid.stayflow.booking.application.service.FinalizeCheckoutService
import com.diid.stayflow.booking.application.service.GivenUpGroup
import com.diid.stayflow.booking.application.service.GuestCheckoutRequestNotices
import com.diid.stayflow.booking.application.service.InHouseBookingEditor
import com.diid.stayflow.booking.application.service.InitiateCheckoutService
import com.diid.stayflow.booking.application.service.ListBookingsService
import com.diid.stayflow.booking.application.service.LockStayHousekeepingService
import com.diid.stayflow.booking.application.service.ManagedReservationDesk
import com.diid.stayflow.booking.application.service.MarkCheckoutInvoicePrintedService
import com.diid.stayflow.booking.application.service.MarkNoShowBookingsService
import com.diid.stayflow.booking.application.service.MoveRoomService
import com.diid.stayflow.booking.application.service.ReadAvailabilityService
import com.diid.stayflow.booking.application.service.ReadBookingForBillingService
import com.diid.stayflow.booking.application.service.ReadBookingService
import com.diid.stayflow.booking.application.service.ReadCheckoutService
import com.diid.stayflow.booking.application.service.ReadEarlyCheckInService
import com.diid.stayflow.booking.application.service.ReadGuestBookingReferencesService
import com.diid.stayflow.booking.application.service.ReadGuestCheckoutService
import com.diid.stayflow.booking.application.service.ReadOccupancyFactsService
import com.diid.stayflow.booking.application.service.ReadProcessSubjectService
import com.diid.stayflow.booking.application.service.ReadReservationBookingService
import com.diid.stayflow.booking.application.service.ReadTapeChartService
import com.diid.stayflow.booking.application.service.ReadUnassignedRoomsService
import com.diid.stayflow.booking.application.service.RecordCheckoutChargesService
import com.diid.stayflow.booking.application.service.ReinstateBookingRoomService
import com.diid.stayflow.booking.application.service.ReinstateBookingService
import com.diid.stayflow.booking.application.service.RequestCheckoutInspectionService
import com.diid.stayflow.booking.application.service.RequestGuestCheckoutService
import com.diid.stayflow.booking.application.service.ReservationCheckoutFlow
import com.diid.stayflow.booking.application.service.ReturnCheckoutKeyService
import com.diid.stayflow.booking.application.service.ReverseCheckInService
import com.diid.stayflow.booking.application.service.RoomAvailabilityChecker
import com.diid.stayflow.booking.application.service.ScheduleStayoverHousekeepingService
import com.diid.stayflow.booking.application.service.SkipCheckoutInspectionService
import com.diid.stayflow.booking.application.service.StayDeparture
import com.diid.stayflow.booking.application.service.UpdateBookingService
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class BookingBeans {
    @Bean fun bookingAuditLinks(
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
    ): BookingAuditLinksUseCase =
        com.diid.stayflow.booking.application.service
            .BookingAuditLinksService(bookings, catalog)

    @Bean fun lockStayHousekeeping(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        reservations: ReservationRepository,
    ): LockStayHousekeepingUseCase = LockStayHousekeepingService(work, bookings, reservations)

    @Bean fun bookingForBillingReader(jdbc: JdbcTemplate): BookingForBillingReader = JdbcBookingForBillingReader(jdbc)

    @Bean fun readBookingForBilling(bookings: BookingForBillingReader): ReadBookingForBillingUseCase =
        ReadBookingForBillingService(
            bookings,
        )

    @Bean fun readReservationBooking(bookings: BookingForBillingReader): ReadReservationBookingUseCase =
        ReadReservationBookingService(
            bookings,
        )

    @Bean fun processSubjectReader(jdbc: JdbcTemplate): ProcessSubjectReader = JdbcProcessSubjectReader(jdbc)

    @Bean fun readProcessSubject(subjects: ProcessSubjectReader): ReadProcessSubjectUseCase = ReadProcessSubjectService(subjects)

    @Bean fun guestBookingReferenceReader(jdbc: JdbcTemplate): GuestBookingReferenceReader = JdbcGuestBookingReferenceReader(jdbc)

    @Bean fun readGuestBookingReferences(
        bookings: GuestBookingReferenceReader,
        access: BookingAccess,
        policies: BookingPolicies,
    ): ReadGuestBookingReferencesUseCase = ReadGuestBookingReferencesService(bookings, access, policies)

    @Bean fun bookingUnitOfWork(manager: PlatformTransactionManager): BookingUnitOfWork = SpringBookingUnitOfWork(manager)

    @Bean fun bookingLocks(jdbc: JdbcTemplate): BookingLocks = JdbcBookingLocks(jdbc)

    @Bean fun bookingRepository(jdbc: JdbcTemplate): BookingRepository = JdbcBookingRepository(jdbc)

    @Bean fun bookingJobFailures(): BookingJobFailures = LoggingBookingJobFailures()

    @Bean fun bookingAccess(
        identity: BookingIdentity,
        authorization: BookingAuthorization,
        accommodations: BookingAccommodations,
        clock: Clock,
        subscription: com.diid.stayflow.booking.application.port.outbound.BookingSubscription,
    ) = BookingAccess(identity, authorization, accommodations, clock, subscription)

    @Bean fun roomAvailabilityChecker(
        bookings: BookingRepository,
        stays: BookingStayWindows,
        locks: BookingLocks,
        catalog: BookingRoomCatalog,
    ) = RoomAvailabilityChecker(bookings, stays, locks, catalog)

    @Bean fun bookingDesk(
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        guests: BookingGuests,
        pricing: BookingPricing,
        folios: BookingFolios,
        locks: BookingLocks,
        checker: RoomAvailabilityChecker,
        policies: BookingPolicies,
        stayGuests: BookingStayGuests,
        journal: BookingJournal,
    ) = BookingDesk(bookings, catalog, guests, pricing, folios, locks, checker, policies, stayGuests, journal)

    @Bean fun bookingJournal(
        bookings: BookingRepository,
        audit: BookingAudit,
    ) = BookingJournal(bookings, audit)

    @Bean fun bookingViews(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        guests: BookingGuests,
        folios: BookingFolios,
        access: BookingAccess,
        stayGuests: BookingStayGuests,
        policies: BookingPolicies,
    ) = BookingViews(work, bookings, catalog, guests, folios, access, stayGuests, policies)

    @Bean fun bookingHousekeepingCandidates(jdbc: JdbcTemplate): BookingHousekeepingCandidates = JdbcBookingHousekeepingCandidates(jdbc)

    @Bean fun scheduleStayoverHousekeeping(
        runner: BookingJobRunner,
        candidates: BookingHousekeepingCandidates,
        access: BookingAccess,
        bookings: BookingRepository,
        reservations: ReservationRepository,
        tasks: BookingHousekeepingTasks,
    ): ScheduleStayoverHousekeepingUseCase = ScheduleStayoverHousekeepingService(runner, candidates, access, bookings, reservations, tasks)

    @Bean fun bookingJobRunner(
        work: BookingUnitOfWork,
        failures: BookingJobFailures,
        clock: Clock,
    ) = BookingJobRunner(work, failures, clock)

    @Bean fun listBookings(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        guests: BookingGuests,
        views: BookingViews,
    ): ListBookingsUseCase = ListBookingsService(work, access, bookings, guests, views)

    @Bean fun readBooking(
        access: BookingAccess,
        views: BookingViews,
    ): ReadBookingUseCase = ReadBookingService(access, views)

    @Bean fun readBookingAvailability(
        work: BookingUnitOfWork,
        access: BookingAccess,
        catalog: BookingRoomCatalog,
        checker: RoomAvailabilityChecker,
        views: BookingViews,
    ): ReadAvailabilityUseCase = ReadAvailabilityService(work, access, catalog, checker, views)

    @Bean fun readTapeChart(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        views: BookingViews,
        history: ReservationHistoryReader,
        occupants: ReservationOccupants,
    ): ReadTapeChartUseCase = ReadTapeChartService(work, access, bookings, catalog, views, history, occupants)

    @Bean fun readUnassignedRooms(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        views: BookingViews,
    ): ReadUnassignedRoomsUseCase = ReadUnassignedRoomsService(work, access, bookings, views)

    @Bean fun bookingCreationRequests(jdbc: JdbcTemplate): BookingCreationRequests = JdbcBookingCreationRequests(jdbc)

    @Bean fun createBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        desk: BookingDesk,
        views: BookingViews,
        requests: BookingCreationRequests,
        locks: BookingLocks,
        bookings: BookingRepository,
        guests: BookingGuestNotices,
    ): CreateBookingUseCase = CreateBookingService(work, access, desk, views, requests, locks, bookings, guests)

    @Bean fun receiveWalkIn(
        work: BookingUnitOfWork,
        create: CreateWalkInBookingUseCase,
        checkIn: CheckInRoomsUseCase,
        early: ReadEarlyCheckInUseCase,
    ): ReceiveWalkInUseCase =
        com.diid.stayflow.booking.application.service
            .ReceiveWalkInService(work, create, checkIn, early)

    @Bean fun createWalkInBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        desk: BookingDesk,
        views: BookingViews,
    ): CreateWalkInBookingUseCase = CreateWalkInBookingService(work, access, desk, views)

    @Bean fun bookingEditPreparation(
        bookings: BookingRepository,
        desk: BookingDesk,
        checker: RoomAvailabilityChecker,
        guests: BookingStayGuests,
        folios: BookingFolios,
    ) = com.diid.stayflow.booking.application.service
        .BookingEditPreparation(bookings, desk, checker, guests, folios)

    @Bean fun updateBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        views: BookingViews,
        inHouse: InHouseBookingEditor,
        preparation: BookingEditPreparation,
    ): UpdateBookingService = UpdateBookingService(work, access, bookings, desk, views, inHouse, preparation)

    @Bean fun confirmBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        views: BookingViews,
        guests: BookingGuestNotices,
    ): ConfirmBookingUseCase = ConfirmBookingService(work, access, bookings, desk, views, guests)

    @Bean fun confirmPaidHold(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        journal: BookingJournal,
        guests: BookingGuestNotices,
    ): ConfirmPaidHoldUseCase = ConfirmPaidHoldService(work, access, bookings, journal, guests)

    @Bean fun bookingGuestMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): BookingGuestMail = EmailBookingGuestMail(mailer, notices)

    @Bean fun bookingGuestNotices(
        contacts: BookingGuestContacts,
        mail: BookingGuestMail,
        failures: BookingGuestNoticeFailures,
    ) = BookingGuestNotices(contacts, mail, failures)

    @Bean fun bookingGuestNoticeFailures(): BookingGuestNoticeFailures = LoggingBookingGuestNoticeFailures()

    @Bean fun cancelBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        views: BookingViews,
        guests: BookingGuestNotices,
    ): CancelBookingUseCase = CancelBookingService(work, access, bookings, desk, views, guests)

    @Bean fun reinstateBooking(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        policies: BookingPolicies,
        folios: BookingFolios,
        views: BookingViews,
    ): ReinstateBookingUseCase = ReinstateBookingService(work, access, bookings, desk, checker, catalog, policies, folios, views)

    @Bean fun reinstateBookingRoom(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        policies: BookingPolicies,
        folios: BookingFolios,
        views: BookingViews,
    ): ReinstateBookingRoomUseCase = ReinstateBookingRoomService(work, access, bookings, desk, checker, catalog, policies, folios, views)

    @Bean fun expireHoldBookings(
        runner: BookingJobRunner,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
    ): ExpireHoldBookingsUseCase = ExpireHoldBookingsService(runner, access, bookings, desk)

    @Bean fun givenUpGroup(
        bookings: BookingRepository,
        billing: ReservationBilling,
        invoices: ReservationCheckoutInvoices,
    ) = GivenUpGroup(bookings, billing, invoices)

    @Bean fun markNoShowBookings(
        runner: BookingJobRunner,
        access: BookingAccess,
        bookings: BookingRepository,
        policies: BookingPolicies,
        desk: BookingDesk,
        group: GivenUpGroup,
    ): MarkNoShowBookingsUseCase = MarkNoShowBookingsService(runner, access, bookings, policies, desk, group)

    @Bean fun readOccupancyFacts(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        reservations: ReservationReportingReader,
        facts: BookingFactsReader,
    ): ReadOccupancyFactsUseCase = ReadOccupancyFactsService(work, access, bookings, reservations, facts)

    @Bean fun inHouseBookingEditor(
        bookings: BookingRepository,
        desk: BookingDesk,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        stays: BookingStays,
        group: GivenUpGroup,
    ) = InHouseBookingEditor(bookings, desk, checker, catalog, stays, group)

    @Bean fun checkInRoom(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        guests: BookingStayGuests,
        stays: BookingStays,
        surcharges: BookingSurcharges,
        charges: BookingStayCharges,
        views: BookingViews,
        guestQr: GuestQrNotifier,
        process: BookingProcessCapture,
        billing: ReservationBilling,
        metrics: BookingStayCounter,
    ): CheckInRoomService =
        CheckInRoomService(
            work,
            access,
            bookings,
            desk,
            checker,
            catalog,
            guests,
            stays,
            surcharges,
            charges,
            views,
            guestQr,
            process,
            billing,
            metrics,
        )

    @Bean fun readEarlyCheckIn(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        surcharges: BookingSurcharges,
    ): ReadEarlyCheckInUseCase = ReadEarlyCheckInService(work, access, bookings, surcharges)

    @Bean fun checkoutFlow(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        desk: BookingDesk,
        inspections: BookingInspections,
        charges: BookingStayCharges,
        folios: BookingFolios,
        stays: BookingStays,
        guests: BookingStayGuests,
        profiles: BookingGuests,
        drafts: CheckoutInvoiceDrafts,
        failures: BookingJobFailures,
        guards: CheckoutGuards,
        access: BookingAccess,
        departure: StayDeparture,
        process: BookingProcessCapture,
        reservationIntents: ReservationCheckoutIntents,
    ) = CheckoutFlow(
        work,
        bookings,
        desk,
        inspections,
        charges,
        folios,
        stays,
        guests,
        profiles,
        drafts,
        failures,
        guards,
        access,
        departure,
        process,
        reservationIntents,
    )

    @Bean fun checkoutGuards(
        guestCash: BookingGuestCash,
        openOrders: BookingOpenOrders,
    ) = CheckoutGuards(guestCash, openOrders)

    @Bean fun stayDeparture(
        desk: BookingDesk,
        catalog: BookingRoomCatalog,
        surcharges: BookingSurcharges,
    ) = StayDeparture(desk, catalog, surcharges)

    @Bean fun checkOutRoom(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        departure: StayDeparture,
        guards: CheckoutGuards,
        charges: BookingStayCharges,
        billing: ReservationBilling,
        invoices: ReservationCheckoutInvoices,
        stays: BookingStays,
        views: BookingViews,
        flow: CheckoutFlow,
    ): CheckOutRoomUseCase =
        CheckOutRoomService(work, access, bookings, desk, departure, guards, charges, billing, invoices, stays, views, flow)

    @Bean fun reverseCheckIn(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        policies: BookingPolicies,
        guards: CheckoutGuards,
        einvoices: BookingEinvoices,
        charges: BookingStayCharges,
        stays: BookingStays,
        guests: BookingStayGuests,
        views: BookingViews,
    ): ReverseCheckInUseCase =
        ReverseCheckInService(work, access, bookings, desk, policies, guards, einvoices, charges, stays, guests, views)

    @Bean fun moveRoom(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        desk: BookingDesk,
        departure: StayDeparture,
        checker: RoomAvailabilityChecker,
        catalog: BookingRoomCatalog,
        stays: BookingStays,
        guests: BookingStayGuests,
        views: BookingViews,
    ): MoveRoomUseCase = MoveRoomService(work, access, bookings, desk, departure, checker, catalog, stays, guests, views)

    @Bean fun readCheckout(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): ReadCheckoutUseCase = ReadCheckoutService(access, flow)

    @Bean fun initiateCheckout(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): InitiateCheckoutUseCase = InitiateCheckoutService(access, flow)

    @Bean fun acceptCheckoutInspection(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        flow: CheckoutFlow,
        chat: ManageCheckoutChatUseCase,
    ): AcceptCheckoutInspectionUseCase = AcceptCheckoutInspectionService(work, access, bookings, flow, chat)

    @Bean fun requestCheckoutInspection(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): RequestCheckoutInspectionUseCase = RequestCheckoutInspectionService(access, flow)

    @Bean fun skipCheckoutInspection(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): SkipCheckoutInspectionUseCase = SkipCheckoutInspectionService(access, flow)

    @Bean fun recordCheckoutCharges(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): RecordCheckoutChargesUseCase = RecordCheckoutChargesService(access, flow)

    @Bean fun markCheckoutInvoicePrinted(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): MarkCheckoutInvoicePrintedUseCase = MarkCheckoutInvoicePrintedService(access, flow)

    @Bean fun returnCheckoutKey(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): ReturnCheckoutKeyUseCase = ReturnCheckoutKeyService(access, flow)

    @Bean fun finalizeCheckout(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): FinalizeCheckoutUseCase = FinalizeCheckoutService(access, flow)

    @Bean fun cancelCheckout(
        access: BookingAccess,
        flow: CheckoutFlow,
    ): CancelCheckoutUseCase = CancelCheckoutService(access, flow)

    @Bean fun readGuestCheckout(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        inspections: BookingInspections,
        roomInspection: GuestCheckoutInspection,
        chat: ReadCheckoutChatUseCase,
        reservations: ManagedReservationRepository,
        reservationFlow: ReservationCheckoutFlow,
    ): ReadGuestCheckoutUseCase =
        ReadGuestCheckoutService(work, access, bookings, inspections, roomInspection, chat, reservations, reservationFlow)

    @Bean fun requestGuestCheckout(
        work: BookingUnitOfWork,
        access: BookingAccess,
        bookings: BookingRepository,
        flow: CheckoutFlow,
        notices: GuestCheckoutRequestNotices,
        read: ReadGuestCheckoutUseCase,
        reservations: ManagedReservationRepository,
        desk: ManagedReservationDesk,
        reservationFlow: ReservationCheckoutFlow,
    ): RequestGuestCheckoutUseCase =
        RequestGuestCheckoutService(work, access, bookings, flow, notices, read, reservations, desk, reservationFlow)

    @Bean fun guestCheckoutRequestNotices(
        work: BookingUnitOfWork,
        bookings: BookingRepository,
        catalog: BookingRoomCatalog,
        onShift: BookingOnShiftStaff,
        holders: BookingPermissionHolders,
        active: BookingActiveStaff,
        notifier: CheckoutRequestNotifier,
        failures: BookingJobFailures,
    ) = GuestCheckoutRequestNotices(work, bookings, catalog, onShift, holders, active, notifier, failures)
}
