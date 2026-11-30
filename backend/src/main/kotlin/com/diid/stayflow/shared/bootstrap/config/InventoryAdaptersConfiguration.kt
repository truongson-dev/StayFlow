package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.RecordGuestOrderPaymentUseCase
import com.diid.stayflow.billing.application.port.inbound.RequireBookingChargeRoomUseCase
import com.diid.stayflow.billing.application.port.inbound.RequireOpenBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.UpdateServiceChargeUseCase
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.port.inbound.LockStayOperationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingFactsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenPayableUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashEntryByIdempotencyKeyUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadSupplierPayablesUseCase
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.ReverseOwnedCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidPayableUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.AuthenticationInventoryIdentityAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.AuthorizationInventoryAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BillingInventoryFolioAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BillingInventoryPaymentsAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BookingGuestInventoryCustomersAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BookingInventoryAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.BookingInventoryGuestStaysAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.ConfigurationInventoryVatAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.FinanceInventoryCashBookAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.FinanceInventoryPayablesAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.FinanceInventorySupplierPaymentsAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.FinanceSupplierBalancesAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.HotelInventoryAuditAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.InventoryAuditItemLabels
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.PropertyInventoryAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.StaffInventoryNamesAdapter
import com.diid.stayflow.inventory.adapter.outbound.crosscontext.TaskInventoryTasksAdapter
import com.diid.stayflow.inventory.application.port.outbound.InventoryAccommodations
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuthorization
import com.diid.stayflow.inventory.application.port.outbound.InventoryBookings
import com.diid.stayflow.inventory.application.port.outbound.InventoryCashBook
import com.diid.stayflow.inventory.application.port.outbound.InventoryFolio
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.application.port.outbound.InventoryIdentity
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomers
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayables
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryStaffNames
import com.diid.stayflow.inventory.application.port.outbound.InventorySupplierPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryTasks
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.application.port.outbound.SupplierBalances
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.task.application.port.inbound.CreateTaskUseCase
import com.diid.stayflow.task.application.port.inbound.WithdrawTaskUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class InventoryAdaptersConfiguration {
    @Bean fun inventoryAudit(
        audit: RecordAuditEventUseCase,
        stays: InventoryGuestStays,
        bookings: BookingAuditLinksUseCase,
        actors: ReadActorContextUseCase,
        catalog: CatalogItemRepository,
        internal: InternalItemRepository,
    ): InventoryAudit = HotelInventoryAuditAdapter(audit, stays, bookings, actors, InventoryAuditItemLabels(catalog, internal))

    @Bean fun inventoryIdentity(identities: ReadCurrentIdentityUseCase): InventoryIdentity =
        AuthenticationInventoryIdentityAdapter(
            identities,
        )

    @Bean fun inventoryAuthorization(authorize: AuthorizeActionUseCase): InventoryAuthorization = AuthorizationInventoryAdapter(authorize)

    @Bean fun inventoryAccommodations(accommodations: ReadAccommodationPmsModeUseCase): InventoryAccommodations =
        PropertyInventoryAdapter(accommodations)

    @Bean fun inventoryBookings(
        bookings: ReadBookingForBillingUseCase,
        locks: LockStayOperationsUseCase,
    ): InventoryBookings = BookingInventoryAdapter(bookings, locks)

    @Bean fun inventoryOrderCustomers(
        bookings: ReadBookingFactsUseCase,
        guests: ReadGuestSummariesUseCase,
        stayFacts: ReadStayForBillingUseCase,
        reservationAccess: ReadReservationAccessUseCase,
        revenueAccounts: com.diid.stayflow.booking.application.port.inbound.ReadReservationRevenueAccountsUseCase,
        rooms: com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase,
    ): InventoryOrderCustomers =
        BookingGuestInventoryCustomersAdapter(bookings, guests, stayFacts, reservationAccess, revenueAccounts, rooms)

    @Bean fun inventoryGuestStays(
        reservations: ReadReservationAccessUseCase,
        bookings: ReadReservationBookingUseCase,
        stays: ReadStayForBillingUseCase,
        locks: LockStayOperationsUseCase,
    ): InventoryGuestStays = BookingInventoryGuestStaysAdapter(reservations, bookings, stays, locks)

    @Bean fun inventoryVatRates(policies: ReadPmsPoliciesUseCase): InventoryVatRates = ConfigurationInventoryVatAdapter(policies)

    @Bean fun inventoryTasks(
        create: CreateTaskUseCase,
        withdraw: WithdrawTaskUseCase,
    ): InventoryTasks = TaskInventoryTasksAdapter(create, withdraw)

    @Bean fun inventoryFolio(
        charges: PostChargeUseCase,
        serviceCharges: UpdateServiceChargeUseCase,
        open: RequireOpenBookingFolioUseCase,
        chargeRooms: RequireBookingChargeRoomUseCase,
    ): InventoryFolio = BillingInventoryFolioAdapter(charges, serviceCharges, open, chargeRooms)

    @Bean fun inventoryPayments(payments: RecordGuestOrderPaymentUseCase): InventoryPayments = BillingInventoryPaymentsAdapter(payments)

    @Bean fun inventoryStaffNames(identities: ReadStaffIdentityContextUseCase): InventoryStaffNames = StaffInventoryNamesAdapter(identities)

    @Bean fun inventoryCashBook(
        cashEntries: RecordCashEntryUseCase,
        reversals: ReverseOwnedCashEntryUseCase,
        keyedEntries: ReadCashEntryByIdempotencyKeyUseCase,
    ): InventoryCashBook = FinanceInventoryCashBookAdapter(cashEntries, reversals, keyedEntries)

    @Bean fun inventorySupplierPayments(
        cashEntries: RecordCashEntryUseCase,
        reversals: ReverseOwnedCashEntryUseCase,
    ): InventorySupplierPayments = FinanceInventorySupplierPaymentsAdapter(cashEntries, reversals)

    @Bean fun inventoryPayables(
        payables: OpenPayableUseCase,
        voids: VoidPayableUseCase,
    ): InventoryPayables = FinanceInventoryPayablesAdapter(payables, voids)

    @Bean fun supplierBalances(payables: ReadSupplierPayablesUseCase): SupplierBalances = FinanceSupplierBalancesAdapter(payables)
}
