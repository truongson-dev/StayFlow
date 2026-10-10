package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.application.port.inbound.AgencyClientLifecycleUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyContactsUseCase
import com.diid.stayflow.agency.application.port.inbound.ReadAgencyDirectoryUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminIdsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerContactsUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueOwnerTicketNotificationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.support.adapter.outbound.crosscontext.AgencySupportAgenciesAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.AgencyTrialAssignmentsAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.AuthenticationSupportAdminsAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.AuthenticationSupportIdentityAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.AuthenticationSupportOwnersAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.AuthorizationSupportAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.IdentitySupportSendersAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.NotificationSupportAdminInboxAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.NotificationSupportAgencyInboxAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.NotificationSupportOwnerInboxAdapter
import com.diid.stayflow.support.adapter.outbound.crosscontext.PropertySupportAccommodationsAdapter
import com.diid.stayflow.support.application.port.outbound.SupportAccommodations
import com.diid.stayflow.support.application.port.outbound.SupportAdminInbox
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportAgencyInbox
import com.diid.stayflow.support.application.port.outbound.SupportAuthorization
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportOwnerInbox
import com.diid.stayflow.support.application.port.outbound.SupportOwners
import com.diid.stayflow.support.application.port.outbound.SupportSenders
import com.diid.stayflow.support.application.port.outbound.TrialAgencyAssignments
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class SupportAdaptersConfiguration {
    @Bean fun supportAgencyAssignments(lifecycle: AgencyClientLifecycleUseCase): TrialAgencyAssignments =
        AgencyTrialAssignmentsAdapter(
            lifecycle,
        )

    @Bean fun supportAuthorization(
        authorize: com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase,
    ): SupportAuthorization = AuthorizationSupportAdapter(authorize)

    @Bean fun supportIdentity(
        current: ReadCurrentIdentityUseCase,
        contexts: ReadActorContextUseCase,
        memberships: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
    ): SupportIdentity = AuthenticationSupportIdentityAdapter(current, contexts, memberships)

    @Bean fun supportAccommodations(
        properties: ReadAccommodationContextUseCase,
        scopes: com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase,
    ): SupportAccommodations = PropertySupportAccommodationsAdapter(properties, scopes)

    @Bean fun supportAgencies(
        directory: ReadAgencyDirectoryUseCase,
        contacts: ReadAgencyContactsUseCase,
    ): SupportAgencies = AgencySupportAgenciesAdapter(directory, contacts)

    @Bean fun supportSenders(contexts: ReadActorContextUseCase): SupportSenders = IdentitySupportSendersAdapter(contexts)

    @Bean fun supportAdmins(
        ids: ListActiveAdminIdsUseCase,
        contacts: ListActiveAdminContactsUseCase,
    ): SupportAdmins = AuthenticationSupportAdminsAdapter(ids, contacts)

    @Bean fun supportOwners(owners: ReadOwnerContactsUseCase): SupportOwners = AuthenticationSupportOwnersAdapter(owners)

    @Bean fun supportAdminInbox(enqueue: EnqueueAdminNotificationUseCase): SupportAdminInbox = NotificationSupportAdminInboxAdapter(enqueue)

    @Bean fun supportOwnerInbox(enqueue: EnqueueOwnerTicketNotificationUseCase): SupportOwnerInbox =
        NotificationSupportOwnerInboxAdapter(
            enqueue,
        )

    @Bean fun supportAgencyInbox(enqueue: EnqueueAgencyNotificationUseCase): SupportAgencyInbox =
        NotificationSupportAgencyInboxAdapter(
            enqueue,
        )
}
