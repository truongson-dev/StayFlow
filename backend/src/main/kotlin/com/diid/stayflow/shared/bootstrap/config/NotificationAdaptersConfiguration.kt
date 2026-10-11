package com.diid.stayflow.shared.bootstrap.config
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateAccessUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.port.inbound.ReadStaffAccessUseCase
import com.diid.stayflow.notification.adapter.outbound.crosscontext.AuthenticationNotificationIdentityAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.AuthorizationNotificationAgencyPermissionsAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.CommunicationChannelMessageEligibilityAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.NotificationAccessContextAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.NotificationOwnerAccessContextAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.PropertyNotificationAgencyReadScopeAdapter
import com.diid.stayflow.notification.adapter.outbound.crosscontext.TaskNotificationEligibilityAdapter
import com.diid.stayflow.notification.application.port.outbound.ChannelMessageEligibility
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyPermissions
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.property.application.port.inbound.ListOwnedAccommodationIdsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadWorkShiftContextUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class NotificationAdaptersConfiguration {
    @Bean fun channelMessageEligibility(
        policy: com.diid.stayflow.communication.application.port.inbound.ReadChannelMessageNotificationPolicyUseCase,
    ): com.diid.stayflow.notification.application.port.outbound.ChannelMessageEligibility =
        com.diid.stayflow.notification.adapter.outbound.crosscontext
            .CommunicationChannelMessageEligibilityAdapter(policy)

    @Bean fun pushNotificationEligibility(tasks: ReadTaskNotificationDeliveryPolicyUseCase): PushNotificationEligibility =
        TaskNotificationEligibilityAdapter(tasks)

    @Bean fun notificationIdentity(
        current: ReadCurrentIdentityUseCase,
        authenticate: AuthenticateAccessUseCase,
    ): NotificationIdentity = AuthenticationNotificationIdentityAdapter(current, authenticate)

    @Bean fun notificationAgencyPermissions(authorize: AuthorizeAdminActionUseCase): NotificationAgencyPermissions =
        AuthorizationNotificationAgencyPermissionsAdapter(authorize)

    @Bean fun notificationAgencyRecipients(
        members: com.diid.stayflow.agency.application.port.inbound.ListAgencyMemberContextsUseCase,
    ): com.diid.stayflow.notification.application.port.outbound.NotificationAgencyRecipients =
        com.diid.stayflow.notification.adapter.outbound.crosscontext
            .AgencyNotificationRecipientsAdapter(members)

    @Bean fun notificationAgencyReadScope(
        properties: ListOwnedAccommodationIdsUseCase,
        permissions: NotificationAgencyPermissions,
        members: com.diid.stayflow.agency.application.port.inbound.ReadAgencyMemberContextUseCase,
        trials: com.diid.stayflow.support.application.port.inbound.ReadVisibleTrialIdsUseCase,
        requests: com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionRequestIdsUseCase,
    ): NotificationAgencyReadScope = PropertyNotificationAgencyReadScopeAdapter(properties, permissions, members, trials, requests)

    @Bean fun notificationOwnerAccessContext(
        actors: ReadActorContextUseCase,
        properties: ReadAccommodationContextUseCase,
    ): NotificationOwnerAccessContext = NotificationOwnerAccessContextAdapter(actors, properties)

    @Bean fun notificationAccessContext(
        actors: ReadActorContextUseCase,
        properties: ReadAccommodationContextUseCase,
        shifts: ReadWorkShiftContextUseCase,
        access: ReadStaffAccessUseCase,
    ): NotificationAccessContext = NotificationAccessContextAdapter(actors, properties, shifts, access)
}
