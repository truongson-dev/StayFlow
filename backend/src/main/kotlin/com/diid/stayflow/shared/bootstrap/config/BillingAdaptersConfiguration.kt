package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.adapter.outbound.crosscontext.AuthenticationBillingIdentityAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.AuthorizationBillingAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.BookingBillingAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.BookingBillingHoldsAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.BookingBillingStayStatusesAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.BookingBillingStaysAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.ConfigurationBillingVatAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.FinanceBillingCashBookAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.FinanceBillingReceivablesAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.GuestBillingContactsAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.HotelBillingAuditAdapter
import com.diid.stayflow.billing.adapter.outbound.crosscontext.PropertyBillingAdapter
import com.diid.stayflow.billing.application.port.outbound.BillingAccommodations
import com.diid.stayflow.billing.application.port.outbound.BillingAudit
import com.diid.stayflow.billing.application.port.outbound.BillingAuthorization
import com.diid.stayflow.billing.application.port.outbound.BillingBookings
import com.diid.stayflow.billing.application.port.outbound.BillingCashBook
import com.diid.stayflow.billing.application.port.outbound.BillingGuestContacts
import com.diid.stayflow.billing.application.port.outbound.BillingHolds
import com.diid.stayflow.billing.application.port.outbound.BillingIdentity
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingStayStatuses
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingVatRates
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.port.inbound.ConfirmPaidHoldUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStayForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadStaysForBillingUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.finance.application.port.inbound.CreditReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadReceivableBalancesUseCase
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.RefundSettledReceivableUseCase
import com.diid.stayflow.finance.application.port.inbound.SearchReceivablePartiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class BillingAdaptersConfiguration {
    @Bean fun billingStayStatuses(stays: ReadStaysForBillingUseCase): BillingStayStatuses = BookingBillingStayStatusesAdapter(stays)

    @Bean fun billingStays(stays: ReadStayForBillingUseCase): BillingStays = BookingBillingStaysAdapter(stays)

    @Bean fun billingAudit(
        audit: RecordAuditEventUseCase,
        bookings: BookingAuditLinksUseCase,
    ): BillingAudit = HotelBillingAuditAdapter(audit, bookings)

    @Bean fun billingIdentity(identities: ReadCurrentIdentityUseCase): BillingIdentity = AuthenticationBillingIdentityAdapter(identities)

    @Bean fun billingAuthorization(authorize: AuthorizeActionUseCase): BillingAuthorization = AuthorizationBillingAdapter(authorize)

    @Bean fun billingAccommodations(accommodations: ReadAccommodationPmsModeUseCase): BillingAccommodations =
        PropertyBillingAdapter(accommodations)

    @Bean fun billingBookings(bookings: ReadBookingForBillingUseCase): BillingBookings = BookingBillingAdapter(bookings)

    @Bean fun billingHolds(holds: ConfirmPaidHoldUseCase): BillingHolds = BookingBillingHoldsAdapter(holds)

    @Bean fun billingGuestContacts(
        bookings: ReadBookingForBillingUseCase,
        guests: ReadGuestSummariesUseCase,
        accommodations: ReadAccommodationContextUseCase,
    ): BillingGuestContacts = GuestBillingContactsAdapter(bookings, guests, accommodations)

    @Bean fun billingCashBook(cashEntries: RecordCashEntryUseCase): BillingCashBook = FinanceBillingCashBookAdapter(cashEntries)

    @Bean fun billingReceivables(
        open: OpenReceivableUseCase,
        credit: CreditReceivableUseCase,
        balances: ReadReceivableBalancesUseCase,
        refund: RefundSettledReceivableUseCase,
        parties: SearchReceivablePartiesUseCase,
    ): BillingReceivables = FinanceBillingReceivablesAdapter(open, credit, balances, refund, parties)

    @Bean fun billingVatRates(policies: ReadPmsPoliciesUseCase): BillingVatRates = ConfigurationBillingVatAdapter(policies)
}
