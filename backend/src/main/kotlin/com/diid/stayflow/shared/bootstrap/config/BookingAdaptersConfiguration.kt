package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.analytic.application.port.inbound.RecordCheckInProcessUseCase
import com.diid.stayflow.analytic.application.port.inbound.RecordCheckoutProgressUseCase
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ListPermissionHoldersUseCase
import com.diid.stayflow.billing.application.port.inbound.CancelFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.CheckReservationSettlementUseCase
import com.diid.stayflow.billing.application.port.inbound.CloseFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishGroupFoliosUseCase
import com.diid.stayflow.billing.application.port.inbound.FinishReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.MergeBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.OpenReservationFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.PreviewRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.PriceReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadCheckoutSettlementsUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioBalanceUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadRoomFeesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReinstateFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceCheckoutChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceReservationCheckoutExtrasUseCase
import com.diid.stayflow.billing.application.port.inbound.ReplaceRoomChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.ReverseCheckInChargesUseCase
import com.diid.stayflow.billing.application.port.inbound.SettleReservationUseCase
import com.diid.stayflow.billing.application.port.inbound.SplitBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.TransferClosedBalanceUseCase
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AnalyticBookingProcessAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthenticationBookingIdentityAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationBookingAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.AuthorizationBookingPermissionHoldersAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.BillingBookingFoliosAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.BillingBookingStayChargesAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.BillingReservationAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.ConfigurationBookingPoliciesAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.EinvoiceBookingEinvoicesAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.EinvoiceCheckoutInvoiceDraftsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.GuestBookingAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.GuestBookingContactsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.GuestBookingStayAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.GuestReservationOccupantsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.GuestReservationReceptionAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.InventoryBookingGuestCashAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.InventoryBookingOpenOrdersAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.NotificationCheckoutRequestAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.NotificationGuestQrAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.NotificationGuestQrWithdrawalsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PricingBookingAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PricingBookingSurchargesAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyBookingAccommodationsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.PropertyBookingRoomCatalogAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.StaffBookingActiveStaffAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.StaffBookingOnShiftAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskBookingHousekeepingAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskBookingInspectionsAdapter
import com.diid.stayflow.booking.adapter.outbound.crosscontext.TaskGuestCheckoutInspectionAdapter
import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStayWindowsUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAccommodations
import com.diid.stayflow.booking.application.port.outbound.BookingActiveStaff
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingEinvoices
import com.diid.stayflow.booking.application.port.outbound.BookingFolios
import com.diid.stayflow.booking.application.port.outbound.BookingGuestCash
import com.diid.stayflow.booking.application.port.outbound.BookingGuestContacts
import com.diid.stayflow.booking.application.port.outbound.BookingGuests
import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingTasks
import com.diid.stayflow.booking.application.port.outbound.BookingIdentity
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingOnShiftStaff
import com.diid.stayflow.booking.application.port.outbound.BookingOpenOrders
import com.diid.stayflow.booking.application.port.outbound.BookingPermissionHolders
import com.diid.stayflow.booking.application.port.outbound.BookingPolicies
import com.diid.stayflow.booking.application.port.outbound.BookingPricing
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayCharges
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.BookingStaySchedule
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.BookingSurcharges
import com.diid.stayflow.booking.application.port.outbound.CheckoutInvoiceDrafts
import com.diid.stayflow.booking.application.port.outbound.CheckoutRequestNotifier
import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.application.port.outbound.GuestQrNotifier
import com.diid.stayflow.booking.application.port.outbound.GuestQrWithdrawals
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationOccupants
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionGuests
import com.diid.stayflow.booking.application.service.BookingStayWindowsService
import com.diid.stayflow.booking.application.service.BookingStaysService
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.QueueCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadBookingEinvoiceIssuedUseCase
import com.diid.stayflow.guest.application.port.inbound.AssignReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.EnsureGuestProfileUseCase
import com.diid.stayflow.guest.application.port.inbound.MarkCheckinGroupUsedUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadBookingIdentityNamesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadBookingPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupForReceptionUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestBookingIdsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadReservationOccupantsUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReleaseReservationPeopleUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleReservationPurgeUseCase
import com.diid.stayflow.guest.application.port.inbound.SearchGuestIdsUseCase
import com.diid.stayflow.guest.application.port.inbound.ValidateGuestProfileUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadOpenBookingOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadPendingGuestCashUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueCheckoutRequestNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestQrReadyNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.WithdrawGuestQrNotificationsUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteEarlyCheckInUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteLateCheckOutUseCase
import com.diid.stayflow.pricing.application.port.inbound.QuoteStayUseCase
import com.diid.stayflow.pricing.application.port.inbound.RedeemVoucherUseCase
import com.diid.stayflow.pricing.application.port.inbound.ReleaseVoucherUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadOnDutyStaffContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.task.application.port.inbound.CancelCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.inbound.CreateScheduledHousekeepingUseCase
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionUseCase
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class BookingAdaptersConfiguration {
    @Bean fun reservationOccupants(reader: ReadReservationOccupantsUseCase): ReservationOccupants =
        GuestReservationOccupantsAdapter(
            reader,
        )

    @Bean fun reservationBilling(
        open: OpenReservationFolioUseCase,
        price: PriceReservationUseCase,
        settle: SettleReservationUseCase,
        check: CheckReservationSettlementUseCase,
        finish: FinishReservationFolioUseCase,
        group: FinishGroupFoliosUseCase,
        extras: ReplaceReservationCheckoutExtrasUseCase,
        checkout: ReadCheckoutSettlementsUseCase,
    ): ReservationBilling = BillingReservationAdapter(open, price, settle, check, finish, group, extras, checkout)

    @Bean fun reservationReceptionGuests(
        register: RegisterStayIdentitiesUseCase,
        assignment: AssignReservationPeopleUseCase,
    ): ReservationReceptionGuests = GuestReservationReceptionAdapter(register, assignment)

    @Bean fun bookingAudit(
        audit: RecordAuditEventUseCase,
        catalog: BookingRoomCatalog,
    ): BookingAudit =
        com.diid.stayflow.booking.adapter.outbound.crosscontext
            .HotelBookingAuditAdapter(audit, catalog)

    @Bean fun guestCheckoutInspection(read: ReadCheckoutInspectionUseCase): GuestCheckoutInspection =
        TaskGuestCheckoutInspectionAdapter(
            read,
        )

    @Bean fun bookingHousekeepingTasks(tasks: CreateScheduledHousekeepingUseCase): BookingHousekeepingTasks =
        TaskBookingHousekeepingAdapter(tasks)

    @Bean fun bookingIdentity(identities: ReadCurrentIdentityUseCase): BookingIdentity = AuthenticationBookingIdentityAdapter(identities)

    @Bean fun bookingAuthorization(authorize: AuthorizeActionUseCase): BookingAuthorization = AuthorizationBookingAdapter(authorize)

    @Bean fun bookingAccommodations(accommodations: ReadAccommodationPmsModeUseCase): BookingAccommodations =
        PropertyBookingAccommodationsAdapter(accommodations)

    @Bean fun bookingRoomCatalog(
        rooms: ReadRoomAvailabilityFactsUseCase,
        roomTypes: ReadRoomTypeFactsUseCase,
        outOfOrder: ReadRoomOutOfOrderFactsUseCase,
    ): BookingRoomCatalog = PropertyBookingRoomCatalogAdapter(rooms, roomTypes, outOfOrder)

    @Bean fun bookingStaySchedule(policies: ReadPmsPoliciesUseCase): BookingStaySchedule =
        com.diid.stayflow.booking.adapter.outbound.crosscontext
            .ConfigurationBookingStayScheduleAdapter(policies)

    @Bean fun bookingPolicies(policies: ReadPmsPoliciesUseCase): BookingPolicies = ConfigurationBookingPoliciesAdapter(policies)

    @Bean fun bookingGuests(
        validate: ValidateGuestProfileUseCase,
        ensure: EnsureGuestProfileUseCase,
        summaries: ReadGuestSummariesUseCase,
        searchIds: SearchGuestIdsUseCase,
        identityNames: ReadBookingIdentityNamesUseCase,
        history: ReadGuestBookingIdsUseCase,
    ): BookingGuests = GuestBookingAdapter(validate, ensure, summaries, searchIds, identityNames, history)

    @Bean fun bookingGuestContacts(
        guests: ReadGuestSummariesUseCase,
        accommodations: ReadAccommodationContextUseCase,
    ): BookingGuestContacts = GuestBookingContactsAdapter(guests, accommodations)

    @Bean fun bookingPricing(
        quote: QuoteStayUseCase,
        redeem: RedeemVoucherUseCase,
        release: ReleaseVoucherUseCase,
    ): BookingPricing = PricingBookingAdapter(quote, redeem, release)

    @Bean fun bookingFolios(
        preview: PreviewRoomChargesUseCase,
        open: OpenFolioUseCase,
        replace: ReplaceRoomChargesUseCase,
        cancel: CancelFolioUseCase,
        balance: ReadFolioBalanceUseCase,
        post: PostChargeUseCase,
        roomFees: ReadRoomFeesUseCase,
        reinstate: ReinstateFolioUseCase,
        transferClosedBalance: TransferClosedBalanceUseCase,
    ): BookingFolios =
        BillingBookingFoliosAdapter(preview, open, replace, cancel, balance, post, roomFees, reinstate, transferClosedBalance)

    @Bean fun bookingStayGuests(
        register: RegisterStayIdentitiesUseCase,
        groups: ReadCheckinGroupForReceptionUseCase,
        markUsed: MarkCheckinGroupUsedUseCase,
        purge: ScheduleIdentityPurgeUseCase,
        ensure: EnsureGuestProfileUseCase,
        assignment: AssignReservationPeopleUseCase,
        people: ReadBookingPeopleUseCase,
        reservationPurge: ScheduleReservationPurgeUseCase,
        release: ReleaseReservationPeopleUseCase,
    ): BookingStayGuests = GuestBookingStayAdapter(register, groups, markUsed, purge, ensure, assignment, people, reservationPurge, release)

    @Bean fun bookingSurcharges(
        early: QuoteEarlyCheckInUseCase,
        late: QuoteLateCheckOutUseCase,
    ): BookingSurcharges = PricingBookingSurchargesAdapter(early, late)

    @Bean fun bookingStayCharges(
        post: PostChargeUseCase,
        replace: ReplaceCheckoutChargesUseCase,
        close: CloseFolioUseCase,
        reverse: ReverseCheckInChargesUseCase,
        lines: ReadFolioLinesUseCase,
        split: SplitBookingFolioUseCase,
        merge: MergeBookingFolioUseCase,
    ): BookingStayCharges = BillingBookingStayChargesAdapter(post, replace, close, reverse, lines, split, merge)

    @Bean fun bookingEinvoices(issued: ReadBookingEinvoiceIssuedUseCase): BookingEinvoices = EinvoiceBookingEinvoicesAdapter(issued)

    @Bean fun bookingInspections(
        create: CreateCheckoutInspectionTaskUseCase,
        outcomes: ReadTaskOutcomesUseCase,
        cancel: CancelCheckoutInspectionsUseCase,
        latest: ReadCheckoutInspectionsUseCase,
    ): BookingInspections = TaskBookingInspectionsAdapter(create, outcomes, cancel, latest)

    @Bean fun bookingProcessCapture(
        checkIns: RecordCheckInProcessUseCase,
        checkouts: RecordCheckoutProgressUseCase,
    ): BookingProcessCapture = AnalyticBookingProcessAdapter(checkIns, checkouts)

    @Bean fun bookingOnShiftStaff(onDuty: ReadOnDutyStaffContextUseCase): BookingOnShiftStaff = StaffBookingOnShiftAdapter(onDuty)

    @Bean fun bookingPermissionHolders(holders: ListPermissionHoldersUseCase): BookingPermissionHolders =
        AuthorizationBookingPermissionHoldersAdapter(holders)

    @Bean fun bookingActiveStaff(staff: ReadStaffIdentityContextUseCase): BookingActiveStaff = StaffBookingActiveStaffAdapter(staff)

    @Bean fun checkoutRequestNotifier(enqueue: EnqueueCheckoutRequestNotificationUseCase): CheckoutRequestNotifier =
        NotificationCheckoutRequestAdapter(enqueue)

    @Bean fun guestQrNotifier(enqueue: EnqueueGuestQrReadyNotificationUseCase): GuestQrNotifier = NotificationGuestQrAdapter(enqueue)

    @Bean fun guestQrWithdrawals(withdraw: WithdrawGuestQrNotificationsUseCase): GuestQrWithdrawals =
        NotificationGuestQrWithdrawalsAdapter(withdraw)

    @Bean fun bookingGuestCash(cash: ReadPendingGuestCashUseCase): BookingGuestCash = InventoryBookingGuestCashAdapter(cash)

    @Bean fun bookingOpenOrders(orders: ReadOpenBookingOrdersUseCase): BookingOpenOrders = InventoryBookingOpenOrdersAdapter(orders)

    @Bean fun checkoutInvoiceDrafts(
        create: CreateCheckoutDraftUseCase,
        queue: QueueCheckoutDraftUseCase,
    ): CheckoutInvoiceDrafts =
        EinvoiceCheckoutInvoiceDraftsAdapter(
            create,
            queue,
        )
}
