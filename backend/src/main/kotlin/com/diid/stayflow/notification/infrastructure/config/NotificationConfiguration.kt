package com.diid.stayflow.notification.infrastructure.config

import com.diid.stayflow.notification.adapter.inbound.scheduling.NotificationSchedules
import com.diid.stayflow.notification.adapter.inbound.web.mapper.NotificationWebMapper
import com.diid.stayflow.notification.adapter.inbound.web.mapper.RuntimeWebMapper
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcAdminNotificationRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcAgencyNotificationRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcNotificationInboxRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcPushRepository
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcTaskNotificationCleanup
import com.diid.stayflow.notification.adapter.outbound.push.FirebaseAndroidPushTransport
import com.diid.stayflow.notification.adapter.outbound.push.LocalizedPushText
import com.diid.stayflow.notification.adapter.outbound.push.SerialPushDispatcher
import com.diid.stayflow.notification.adapter.outbound.push.SpringPushWakeup
import com.diid.stayflow.notification.adapter.outbound.transaction.SpringNotificationUnitOfWork
import com.diid.stayflow.notification.application.port.inbound.CancelTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.CountUnreadAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.CountUnreadAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.CountUnreadNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.DeleteTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueChannelMessageNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueCheckoutRequestNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueDebtDueNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestQrReadyNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueOwnerTicketNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueProcessNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueStaffNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueSubscriptionExpiringNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueWorkShiftEndingNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.ListAdminNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.ListAgencyNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.ListNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAdminNotificationReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAgencyNotificationReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllAdminNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllAgencyNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkAllNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkChannelNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.inbound.MarkNotificationReadUseCase
import com.diid.stayflow.notification.application.port.inbound.PulseNotificationStreamsUseCase
import com.diid.stayflow.notification.application.port.inbound.RegisterPushDeviceUseCase
import com.diid.stayflow.notification.application.port.inbound.RelocateTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.RevokePushDeviceUseCase
import com.diid.stayflow.notification.application.port.inbound.SubscribeAdminNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.inbound.SubscribeAgencyNotificationStreamUseCase
import com.diid.stayflow.notification.application.port.inbound.WithdrawGuestQrNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.ChannelMessageEligibility
import com.diid.stayflow.notification.application.port.outbound.NotificationAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyPermissions
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationIdentity
import com.diid.stayflow.notification.application.port.outbound.NotificationOwnerAccessContext
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamPublisher
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSubscribers
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.notification.application.service.AdminNotificationStreamService
import com.diid.stayflow.notification.application.service.AgencyNotificationStreamService
import com.diid.stayflow.notification.application.service.CancelTaskNotificationsService
import com.diid.stayflow.notification.application.service.CountUnreadAdminNotificationsService
import com.diid.stayflow.notification.application.service.CountUnreadAgencyNotificationsService
import com.diid.stayflow.notification.application.service.CountUnreadNotificationsService
import com.diid.stayflow.notification.application.service.DeleteTaskNotificationsService
import com.diid.stayflow.notification.application.service.DispatchPushNotificationsService
import com.diid.stayflow.notification.application.service.EnqueueAdminNotificationService
import com.diid.stayflow.notification.application.service.EnqueueAgencyNotificationService
import com.diid.stayflow.notification.application.service.EnqueueChannelMessageNotificationService
import com.diid.stayflow.notification.application.service.EnqueueCheckoutRequestNotificationService
import com.diid.stayflow.notification.application.service.EnqueueDebtDueNotificationService
import com.diid.stayflow.notification.application.service.EnqueueGuestQrReadyNotificationService
import com.diid.stayflow.notification.application.service.EnqueueOwnerTicketNotificationService
import com.diid.stayflow.notification.application.service.EnqueueProcessNotificationService
import com.diid.stayflow.notification.application.service.EnqueueStaffNotificationService
import com.diid.stayflow.notification.application.service.EnqueueSubscriptionExpiringNotificationService
import com.diid.stayflow.notification.application.service.EnqueueWorkShiftEndingNotificationService
import com.diid.stayflow.notification.application.service.ListAdminNotificationsService
import com.diid.stayflow.notification.application.service.ListAgencyNotificationsService
import com.diid.stayflow.notification.application.service.ListNotificationsService
import com.diid.stayflow.notification.application.service.MarkAdminNotificationReadService
import com.diid.stayflow.notification.application.service.MarkAgencyNotificationReadService
import com.diid.stayflow.notification.application.service.MarkAllAdminNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkAllAgencyNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkAllNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkChannelNotificationsReadService
import com.diid.stayflow.notification.application.service.MarkNotificationReadService
import com.diid.stayflow.notification.application.service.NotificationAccess
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.application.service.NotificationStreamService
import com.diid.stayflow.notification.application.service.RegisterPushDeviceService
import com.diid.stayflow.notification.application.service.RelocateTaskNotificationsService
import com.diid.stayflow.notification.application.service.RevokePushDeviceService
import com.diid.stayflow.notification.application.service.WithdrawGuestQrNotificationsService
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import com.diid.stayflow.notification.domain.port.outbound.TaskNotificationCleanup
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.MessageSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:notification.properties")
class NotificationConfiguration {
    @Bean(destroyMethod = "close")
    fun notificationUpdates(publisher: NotificationStreamPublisher): NotificationUpdates =
        com.diid.stayflow.notification.adapter.outbound.realtime
            .AfterCommitNotificationUpdates(publisher)

    @Bean fun notificationRuntimeScheduler() =
        org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler().apply {
            poolSize = 2
            setThreadNamePrefix("notification-scheduled-")
        }

    @Bean fun notificationUnitOfWork(manager: PlatformTransactionManager): NotificationUnitOfWork = SpringNotificationUnitOfWork(manager)

    @Bean fun notificationBoundary() = NotificationBoundary()

    @Bean fun pushRepository(jdbc: JdbcTemplate): PushRepository = JdbcPushRepository(jdbc)

    @Bean fun pushRepositories(
        jdbc: JdbcTemplate,
        staff: PushRepository,
    ): PushRepositories =
        JdbcPushRepository(jdbc, NotificationAudience.OWNER).let { owner ->
            PushRepositories {
                if (it ==
                    NotificationAudience.OWNER
                ) {
                    owner
                } else {
                    staff
                }
            }
        }

    @Bean fun notificationInboxRepositories(jdbc: JdbcTemplate): NotificationInboxRepositories =
        NotificationAudience.HOTEL
            .associateWith {
                JdbcNotificationInboxRepository(jdbc, it)
            }.let { inboxes -> NotificationInboxRepositories { inboxes.getValue(it) } }

    @Bean fun notificationAccess(
        context: NotificationAccessContext,
        owners: NotificationOwnerAccessContext,
        subscription: NotificationSubscription,
        clock: Clock,
    ) = NotificationAccess(context, clock, subscription, owners = owners)

    @Bean(destroyMethod = "close")
    fun androidPushTransport(
        @Value("\${notification.push.enabled:false}") enabled: Boolean,
        @Value("\${notification.push.credentials-json:}") credentialsJson: String,
        clock: Clock,
        messages: MessageSource,
    ): AndroidPushTransport = FirebaseAndroidPushTransport(enabled, credentialsJson, clock, text = LocalizedPushText(messages))

    @Bean(destroyMethod = "close")
    fun pushWakeup(dispatcher: ObjectProvider<DispatchPushNotificationsUseCase>): SpringPushWakeup = SpringPushWakeup(dispatcher)

    @Bean fun notificationRuntimeTelemetry(): RuntimeTelemetry =
        RuntimeTelemetry { stage, id, code -> LoggerFactory.getLogger("NotificationRuntime").warn("{} {} will retry: {}", stage, id, code) }

    @Bean fun registerPushDeviceUseCase(
        repository: PushRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
        clock: Clock,
    ): RegisterPushDeviceUseCase = RegisterPushDeviceService(repository, access, work, boundary, clock)

    @Bean fun revokePushDeviceUseCase(
        repository: PushRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
        clock: Clock,
    ): RevokePushDeviceUseCase = RevokePushDeviceService(repository, access, work, boundary, clock)

    @Bean fun enqueueStaffNotificationUseCase(
        repository: PushRepository,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueStaffNotificationUseCase = EnqueueStaffNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueChannelMessageNotificationUseCase(
        repository: PushRepository,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueChannelMessageNotificationUseCase =
        EnqueueChannelMessageNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueProcessNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueProcessNotificationUseCase = EnqueueProcessNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueOwnerTicketNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueOwnerTicketNotificationUseCase = EnqueueOwnerTicketNotificationService(repository, work, clock, boundary, updates)

    @Bean fun enqueueCheckoutRequestNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueCheckoutRequestNotificationUseCase =
        EnqueueCheckoutRequestNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueDebtDueNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueDebtDueNotificationUseCase = EnqueueDebtDueNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueSubscriptionExpiringNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueSubscriptionExpiringNotificationUseCase =
        EnqueueSubscriptionExpiringNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueWorkShiftEndingNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueWorkShiftEndingNotificationUseCase =
        EnqueueWorkShiftEndingNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun enqueueGuestQrReadyNotificationUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        wakeup: PushWakeup,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueGuestQrReadyNotificationUseCase = EnqueueGuestQrReadyNotificationService(repository, work, wakeup, clock, boundary, updates)

    @Bean fun withdrawGuestQrNotificationsUseCase(
        inboxes: NotificationInboxRepositories,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        clock: Clock,
        boundary: NotificationBoundary,
    ): WithdrawGuestQrNotificationsUseCase =
        WithdrawGuestQrNotificationsService(inboxes.of(NotificationAudience.STAFF), work, updates, clock, boundary)

    @Bean fun taskNotificationCleanup(jdbc: JdbcTemplate): TaskNotificationCleanup = JdbcTaskNotificationCleanup(jdbc)

    @Bean fun deleteTaskNotificationsUseCase(
        repository: TaskNotificationCleanup,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
    ): DeleteTaskNotificationsUseCase = DeleteTaskNotificationsService(repository, work, updates, boundary)

    @Bean fun cancelTaskNotificationsUseCase(
        repository: PushRepository,
        inboxes: NotificationInboxRepositories,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        clock: Clock,
        boundary: NotificationBoundary,
    ): CancelTaskNotificationsUseCase =
        CancelTaskNotificationsService(repository, inboxes.of(NotificationAudience.STAFF), work, updates, clock, boundary)

    @Bean fun relocateTaskNotificationsUseCase(
        inboxes: NotificationInboxRepositories,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
    ): RelocateTaskNotificationsUseCase = RelocateTaskNotificationsService(inboxes.of(NotificationAudience.STAFF), work, updates, boundary)

    @Bean fun dispatchPushNotificationsUseCase(
        repository: PushRepositories,
        work: NotificationUnitOfWork,
        eligibility: PushNotificationEligibility,
        transport: AndroidPushTransport,
        clock: Clock,
        telemetry: RuntimeTelemetry,
        channelEligibility: ChannelMessageEligibility,
        metrics: PushDeliveryCounter,
    ): DispatchPushNotificationsUseCase =
        SerialPushDispatcher(
            DispatchPushNotificationsService(repository, work, eligibility, transport, clock, telemetry, channelEligibility, metrics),
        )

    @Bean fun listNotificationsUseCase(
        repository: NotificationInboxRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): ListNotificationsUseCase = ListNotificationsService(repository, access, work, boundary)

    @Bean fun countUnreadNotificationsUseCase(
        repository: NotificationInboxRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): CountUnreadNotificationsUseCase = CountUnreadNotificationsService(repository, access, work, boundary)

    @Bean fun markNotificationReadUseCase(
        repository: NotificationInboxRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkNotificationReadUseCase = MarkNotificationReadService(repository, access, work, updates, boundary, clock)

    @Bean fun markAllNotificationsReadUseCase(
        repository: NotificationInboxRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkAllNotificationsReadUseCase = MarkAllNotificationsReadService(repository, access, work, updates, boundary, clock)

    @Bean fun markChannelNotificationsReadUseCase(
        repository: NotificationInboxRepositories,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkChannelNotificationsReadUseCase = MarkChannelNotificationsReadService(repository, access, work, updates, boundary, clock)

    @Bean fun notificationStreamService(
        identity: NotificationIdentity,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
        subscribers: NotificationStreamSubscribers,
    ) = NotificationStreamService(identity, access, work, boundary, subscribers)

    @Bean fun notificationSchedules(
        push: DispatchPushNotificationsUseCase,
        streams: PulseNotificationStreamsUseCase,
        @Value("\${notification.runtime.scheduling-enabled}") enabled: Boolean,
    ) = NotificationSchedules(push, streams, enabled)

    @Bean fun adminNotificationRepository(jdbc: JdbcTemplate): AdminNotificationRepository = JdbcAdminNotificationRepository(jdbc)

    @Bean fun enqueueAdminNotificationUseCase(
        notifications: AdminNotificationRepository,
        work: NotificationUnitOfWork,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
    ): EnqueueAdminNotificationUseCase = EnqueueAdminNotificationService(notifications, work, clock, boundary, updates)

    @Bean fun listAdminNotificationsUseCase(
        notifications: AdminNotificationRepository,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): ListAdminNotificationsUseCase = ListAdminNotificationsService(notifications, access, work, boundary)

    @Bean fun countUnreadAdminNotificationsUseCase(
        notifications: AdminNotificationRepository,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): CountUnreadAdminNotificationsUseCase = CountUnreadAdminNotificationsService(notifications, access, work, boundary)

    @Bean fun markAdminNotificationReadUseCase(
        notifications: AdminNotificationRepository,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkAdminNotificationReadUseCase = MarkAdminNotificationReadService(notifications, access, work, updates, boundary, clock)

    @Bean fun markAllAdminNotificationsReadUseCase(
        notifications: AdminNotificationRepository,
        access: NotificationAccess,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkAllAdminNotificationsReadUseCase = MarkAllAdminNotificationsReadService(notifications, access, work, updates, boundary, clock)

    @Bean fun subscribeAdminNotificationStreamUseCase(
        identity: NotificationIdentity,
        access: NotificationAccess,
        boundary: NotificationBoundary,
        subscribers: NotificationStreamSubscribers,
    ): SubscribeAdminNotificationStreamUseCase = AdminNotificationStreamService(identity, access, boundary, subscribers)

    @Bean fun agencyNotificationRepository(jdbc: JdbcTemplate): AgencyNotificationRepository = JdbcAgencyNotificationRepository(jdbc)

    @Bean fun enqueueAgencyNotificationUseCase(
        notifications: AgencyNotificationRepository,
        permissions: NotificationAgencyPermissions,
        work: NotificationUnitOfWork,
        clock: Clock,
        boundary: NotificationBoundary,
        updates: NotificationUpdates,
        recipients: com.diid.stayflow.notification.application.port.outbound.NotificationAgencyRecipients,
    ): EnqueueAgencyNotificationUseCase =
        EnqueueAgencyNotificationService(notifications, permissions, work, clock, boundary, updates, recipients)

    @Bean fun listAgencyNotificationsUseCase(
        notifications: AgencyNotificationRepository,
        access: NotificationAccess,
        scopes: NotificationAgencyReadScope,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): ListAgencyNotificationsUseCase = ListAgencyNotificationsService(notifications, access, scopes, work, boundary)

    @Bean fun countUnreadAgencyNotificationsUseCase(
        notifications: AgencyNotificationRepository,
        access: NotificationAccess,
        scopes: NotificationAgencyReadScope,
        work: NotificationUnitOfWork,
        boundary: NotificationBoundary,
    ): CountUnreadAgencyNotificationsUseCase = CountUnreadAgencyNotificationsService(notifications, access, scopes, work, boundary)

    @Bean fun markAgencyNotificationReadUseCase(
        notifications: AgencyNotificationRepository,
        access: NotificationAccess,
        scopes: NotificationAgencyReadScope,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkAgencyNotificationReadUseCase = MarkAgencyNotificationReadService(notifications, access, scopes, work, updates, boundary, clock)

    @Bean fun markAllAgencyNotificationsReadUseCase(
        notifications: AgencyNotificationRepository,
        access: NotificationAccess,
        scopes: NotificationAgencyReadScope,
        work: NotificationUnitOfWork,
        updates: NotificationUpdates,
        boundary: NotificationBoundary,
        clock: Clock,
    ): MarkAllAgencyNotificationsReadUseCase =
        MarkAllAgencyNotificationsReadService(notifications, access, scopes, work, updates, boundary, clock)

    @Bean fun subscribeAgencyNotificationStreamUseCase(
        identity: NotificationIdentity,
        access: NotificationAccess,
        boundary: NotificationBoundary,
        subscribers: NotificationStreamSubscribers,
    ): SubscribeAgencyNotificationStreamUseCase = AgencyNotificationStreamService(identity, access, boundary, subscribers)

    @Bean fun notificationRuntimeWebMapper() = RuntimeWebMapper()

    @Bean fun notificationWebMapper() = NotificationWebMapper()
}
