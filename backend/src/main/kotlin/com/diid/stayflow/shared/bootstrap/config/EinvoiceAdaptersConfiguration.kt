package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ConsumeActionVerificationUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.RequestActionVerificationUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioLinesUseCase
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingRoomNightsUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.AuthenticationEinvoiceActionAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.AuthenticationEinvoiceIdentityAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.AuthorizationEinvoiceAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.BillingEinvoiceFoliosAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.BookingEinvoiceAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.BookingEinvoiceRoomStaysAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.ConfigurationEinvoicePoliciesAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.FinanceEinvoiceReceivablesAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.GuestEinvoiceAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.HotelEinvoiceAuditAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.OwnerEinvoiceContactsAdapter
import com.diid.stayflow.einvoice.adapter.outbound.crosscontext.PropertyEinvoiceAdapter
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAccommodations
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceActionVerification
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuthorization
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBookings
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFolios
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceGuests
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceIdentity
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceOwners
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceReceivables
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceRoomStays
import com.diid.stayflow.finance.application.port.inbound.ReadReceivablePartiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class EinvoiceAdaptersConfiguration {
    @Bean fun einvoiceAudit(
        audit: RecordAuditEventUseCase,
        bookings: BookingAuditLinksUseCase,
    ): EinvoiceAudit = HotelEinvoiceAuditAdapter(audit, bookings)

    @Bean fun einvoiceIdentity(identities: ReadCurrentIdentityUseCase): EinvoiceIdentity = AuthenticationEinvoiceIdentityAdapter(identities)

    @Bean fun einvoiceAuthorization(authorize: AuthorizeActionUseCase): EinvoiceAuthorization = AuthorizationEinvoiceAdapter(authorize)

    @Bean fun einvoiceAccommodations(accommodations: ReadAccommodationPmsModeUseCase): EinvoiceAccommodations =
        PropertyEinvoiceAdapter(accommodations)

    @Bean fun einvoiceOwners(
        accommodations: ReadAccommodationContextUseCase,
        owners: ReadOwnerContactsUseCase,
    ): EinvoiceOwners = OwnerEinvoiceContactsAdapter(accommodations, owners)

    @Bean fun einvoicePolicies(policies: ReadPmsPoliciesUseCase): EinvoicePolicies = ConfigurationEinvoicePoliciesAdapter(policies)

    @Bean fun einvoiceFolios(folios: ReadFolioLinesUseCase): EinvoiceFolios = BillingEinvoiceFoliosAdapter(folios)

    @Bean fun einvoiceBookings(bookings: ReadBookingForBillingUseCase): EinvoiceBookings = BookingEinvoiceAdapter(bookings)

    @Bean fun einvoiceRoomStays(nights: ReadBookingRoomNightsUseCase): EinvoiceRoomStays = BookingEinvoiceRoomStaysAdapter(nights)

    @Bean fun einvoiceReceivables(parties: ReadReceivablePartiesUseCase): EinvoiceReceivables = FinanceEinvoiceReceivablesAdapter(parties)

    @Bean fun einvoiceGuests(guests: ReadGuestSummariesUseCase): EinvoiceGuests = GuestEinvoiceAdapter(guests)

    @Bean fun einvoiceActionVerification(
        request: RequestActionVerificationUseCase,
        consume: ConsumeActionVerificationUseCase,
    ): EinvoiceActionVerification = AuthenticationEinvoiceActionAdapter(request, consume)
}
