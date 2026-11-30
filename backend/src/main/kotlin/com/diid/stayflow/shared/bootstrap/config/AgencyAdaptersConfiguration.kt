package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.agency.adapter.outbound.crosscontext.AuthenticationAgencyCredentialsAdapter
import com.diid.stayflow.agency.adapter.outbound.crosscontext.AuthenticationAgencyIdentityAdapter
import com.diid.stayflow.agency.adapter.outbound.crosscontext.AuthorizationAgencyAdapter
import com.diid.stayflow.agency.adapter.outbound.crosscontext.NotificationAgencyInboxAdapter
import com.diid.stayflow.agency.adapter.outbound.crosscontext.PropertyAgencyClientsAdapter
import com.diid.stayflow.agency.application.port.outbound.AgencyAuthorization
import com.diid.stayflow.agency.application.port.outbound.AgencyClients
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyIdentity
import com.diid.stayflow.agency.application.port.outbound.AgencyInbox
import com.diid.stayflow.agency.application.port.outbound.ReadAgencyClientContext
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.inbound.CreateAgencyCredentialUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeAgencySessionsUseCase
import com.diid.stayflow.authorization.application.port.inbound.InitializeAgencyMembershipAccessUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class AgencyAdaptersConfiguration {
    @Bean fun agencyClientContext(
        properties: com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase,
        trials: com.diid.stayflow.support.application.port.inbound.ReadTrialAgencyContextUseCase,
    ): ReadAgencyClientContext =
        com.diid.stayflow.agency.adapter.outbound.crosscontext
            .AgencyClientContextAdapter(properties, trials)

    @Bean fun agencyAuthorization(
        authorize: com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase,
        initialize: com.diid.stayflow.authorization.application.port.inbound.InitializeAdminAccessUseCase,
        membership: InitializeAgencyMembershipAccessUseCase,
    ): AgencyAuthorization = AuthorizationAgencyAdapter(authorize, initialize, membership)

    @Bean fun agencyClients(
        count: com.diid.stayflow.property.application.port.inbound.CountAgencyClientsUseCase,
        transfer: com.diid.stayflow.property.application.port.inbound.TransferAgencyClientsUseCase,
    ): AgencyClients = PropertyAgencyClientsAdapter(count, transfer)

    @Bean fun agencyIdentity(
        current: ReadCurrentIdentityUseCase,
        contexts: ReadActorContextUseCase,
    ): AgencyIdentity = AuthenticationAgencyIdentityAdapter(current, contexts)

    @Bean fun agencyCredentials(
        create: CreateAgencyCredentialUseCase,
        change: ChangeLoginEmailUseCase,
        revoke: RevokeAgencySessionsUseCase,
        locks: com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase,
    ): AgencyCredentials = AuthenticationAgencyCredentialsAdapter(create, change, revoke, locks)

    @Bean fun agencyInbox(enqueue: com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase): AgencyInbox =
        NotificationAgencyInboxAdapter(enqueue)
}
