package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeTenantAdministrationUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutCommunicationContextUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AgencyConversationAccessAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthenticationCommunicationContextAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthenticationCommunicationIdentityAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthorizationCommunicationAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthorizationCommunicationAdministrationAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.AuthorizationCommunicationRolesAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.BookingCommunicationContextAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.CommunicationProfilesAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.HotelCommunicationAuditAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.PropertyCommunicationAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.ReservationCommunicationAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.StaffCommunicationActivityAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.StaffCommunicationAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.TaskCommunicationContextAdapter
import com.diid.stayflow.communication.adapter.outbound.crosscontext.TaskGuestMessageAlertsAdapter
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.CommunicationActorContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationAudit
import com.diid.stayflow.communication.application.port.outbound.CommunicationCapabilities
import com.diid.stayflow.communication.application.port.outbound.CommunicationCheckoutContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestMessageAlerts
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationProperty
import com.diid.stayflow.communication.application.port.outbound.CommunicationReservation
import com.diid.stayflow.communication.application.port.outbound.CommunicationRoles
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaff
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationTaskContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationTenantAdministration
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.task.application.port.inbound.AlertGuestMessageUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskCommunicationContextUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class CommunicationAdaptersConfiguration {
    @Bean fun agencyConversationAccess(
        current: ReadCurrentIdentityUseCase,
        accounts: ReadActorContextUseCase,
        memberships: ReadAgencyMemberContextUseCase,
        members: ListAgencyMemberContextsUseCase,
        permissions: AuthorizeAdminActionUseCase,
    ): AgencyConversationAccess = AgencyConversationAccessAdapter(current, accounts, memberships, members, permissions)

    @Bean fun communicationAudit(
        audit: RecordAuditEventUseCase,
        channels: ChannelRepository,
    ): CommunicationAudit = HotelCommunicationAuditAdapter(audit, channels)

    @Bean fun communicationStaffActivity(
        activities: AppendStaffActivityUseCase,
        audit: CommunicationAudit,
    ): CommunicationStaffActivity = StaffCommunicationActivityAdapter(activities, audit)

    @Bean fun communicationIdentity(
        current: ReadCurrentIdentityUseCase,
        authenticate: AuthenticateAccessUseCase,
    ): CommunicationIdentity = AuthenticationCommunicationIdentityAdapter(current, authenticate)

    @Bean fun communicationActorContext(actors: ReadActorContextUseCase): CommunicationActorContext =
        AuthenticationCommunicationContextAdapter(actors)

    @Bean fun communicationProperty(
        properties: ReadAccommodationContextUseCase,
        rooms: ReadRoomContextUseCase,
    ): CommunicationProperty = PropertyCommunicationAdapter(properties, rooms)

    @Bean fun communicationReservation(reservations: ReadReservationAccessUseCase): CommunicationReservation =
        ReservationCommunicationAdapter(reservations)

    @Bean fun communicationProfiles(
        profiles: ReadStaffIdentityContextUseCase,
        actors: ReadActorContextUseCase,
    ): CommunicationProfiles = CommunicationProfilesAdapter(profiles, actors)

    @Bean fun communicationStaff(shifts: ReadWorkShiftContextUseCase): CommunicationStaff = StaffCommunicationAdapter(shifts)

    @Bean fun communicationRoles(access: ReadStaffAccessUseCase): CommunicationRoles = AuthorizationCommunicationRolesAdapter(access)

    @Bean fun communicationCapabilities(authorize: AuthorizeActionUseCase): CommunicationCapabilities =
        AuthorizationCommunicationAdapter(authorize)

    @Bean fun communicationTenantAdministration(administrators: AuthorizeTenantAdministrationUseCase): CommunicationTenantAdministration =
        AuthorizationCommunicationAdministrationAdapter(administrators)

    @Bean fun communicationCheckoutContext(checkouts: ReadCheckoutCommunicationContextUseCase): CommunicationCheckoutContext =
        BookingCommunicationContextAdapter(checkouts)

    @Bean fun communicationTaskContext(tasks: ReadTaskCommunicationContextUseCase): CommunicationTaskContext =
        TaskCommunicationContextAdapter(tasks)

    @Bean fun communicationGuestMessageAlerts(alert: AlertGuestMessageUseCase): CommunicationGuestMessageAlerts =
        TaskGuestMessageAlertsAdapter(alert)
}
