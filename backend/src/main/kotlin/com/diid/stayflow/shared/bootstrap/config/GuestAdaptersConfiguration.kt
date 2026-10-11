package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadGuestBookingReferencesUseCase
import com.diid.stayflow.booking.application.port.inbound.RenderGuestDeclarationLinkUseCase
import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.guest.adapter.outbound.crosscontext.AuthenticationGuestActorAdapter
import com.diid.stayflow.guest.adapter.outbound.crosscontext.AuthorizationGuestAdapter
import com.diid.stayflow.guest.adapter.outbound.crosscontext.BookingGuestReferencesAdapter
import com.diid.stayflow.guest.adapter.outbound.crosscontext.ConfigurationGuestRetentionAdapter
import com.diid.stayflow.guest.adapter.outbound.crosscontext.PropertyGuestAccommodationAdapter
import com.diid.stayflow.guest.adapter.outbound.crosscontext.ReservationGuestDeclarationLinkAdapter
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestBookingReferences
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestDeclarationLinks
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GuestAdaptersConfiguration {
    @Bean fun guestAudit(
        audit: com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase,
    ): com.diid.stayflow.guest.application.port.outbound.GuestAudit =
        com.diid.stayflow.guest.adapter.outbound.crosscontext
            .HotelGuestAuditAdapter(audit)

    @Bean fun guestRoomAvailability(
        availability: com.diid.stayflow.booking.application.port.inbound.ReadRoomTypeAvailabilityFactsUseCase,
    ): com.diid.stayflow.guest.application.port.outbound.GuestRoomAvailability =
        com.diid.stayflow.guest.adapter.outbound.crosscontext
            .BookingGuestRoomAvailabilityAdapter(availability)

    @Bean fun guestRoomTypes(
        types: com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase,
    ): com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes =
        com.diid.stayflow.guest.adapter.outbound.crosscontext
            .PropertyGuestRoomTypesAdapter(types)

    @Bean fun guestStreamIdentity(
        authenticate: com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase,
    ): com.diid.stayflow.guest.application.port.outbound.GuestStreamIdentity =
        com.diid.stayflow.guest.adapter.outbound.crosscontext
            .AuthenticationGuestStreamAdapter(authenticate)

    @Bean fun guestCurrentActor(identities: ReadCurrentIdentityUseCase): GuestCurrentActor = AuthenticationGuestActorAdapter(identities)

    @Bean fun guestAuthorization(authorize: AuthorizeActionUseCase): GuestAuthorization = AuthorizationGuestAdapter(authorize)

    @Bean fun guestAccommodations(properties: ReadAccommodationContextUseCase): GuestAccommodations =
        PropertyGuestAccommodationAdapter(properties)

    @Bean fun guestRetentionPolicies(policies: ReadPmsPoliciesUseCase): GuestRetentionPolicies =
        ConfigurationGuestRetentionAdapter(
            policies,
        )

    @Bean fun guestDeclarationLinks(render: RenderGuestDeclarationLinkUseCase): GuestDeclarationLinks =
        ReservationGuestDeclarationLinkAdapter(render)

    @Bean fun guestBookingReferences(references: ReadGuestBookingReferencesUseCase): GuestBookingReferences =
        BookingGuestReferencesAdapter(references)
}
