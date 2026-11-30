package com.diid.stayflow.subscription.infrastructure.config

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailNotices
import com.diid.stayflow.shared.infrastructure.mail.MailSettings
import com.diid.stayflow.subscription.adapter.outbound.email.EmailSubscriptionReminderMail
import com.diid.stayflow.subscription.adapter.outbound.email.EmailSubscriptionRequestMail
import com.diid.stayflow.subscription.adapter.outbound.logging.LoggingSubscriptionReminderFailures
import com.diid.stayflow.subscription.adapter.outbound.media.ImageIoPaymentQrNormalizer
import com.diid.stayflow.subscription.adapter.outbound.persistence.JdbcSubscriptionRepository
import com.diid.stayflow.subscription.adapter.outbound.transaction.SpringSubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.port.inbound.RemindExpiringSubscriptionsUseCase
import com.diid.stayflow.subscription.application.port.inbound.SubscriptionRequestsUseCase
import com.diid.stayflow.subscription.application.port.outbound.OwnerProperties
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderDirectory
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderFailures
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionReminderNotices
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestMail
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.PaymentQrService
import com.diid.stayflow.subscription.application.service.RemindExpiringSubscriptionsService
import com.diid.stayflow.subscription.application.service.SubscriptionCatalogService
import com.diid.stayflow.subscription.application.service.SubscriptionComposer
import com.diid.stayflow.subscription.application.service.SubscriptionPricesService
import com.diid.stayflow.subscription.application.service.SubscriptionRequestAnnouncer
import com.diid.stayflow.subscription.application.service.SubscriptionRequestsService
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.PropertySource
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
@PropertySource("classpath:subscription.properties")
class SubscriptionConfiguration {
    @Bean fun remindExpiringSubscriptions(
        work: SubscriptionUnitOfWork,
        repository: SubscriptionRepository,
        directory: SubscriptionReminderDirectory,
        notices: SubscriptionReminderNotices,
        mail: SubscriptionReminderMail,
        failures: SubscriptionReminderFailures,
        clock: Clock,
    ): RemindExpiringSubscriptionsUseCase = RemindExpiringSubscriptionsService(work, repository, directory, notices, mail, failures, clock)

    @Bean fun subscriptionReminderFailures(): SubscriptionReminderFailures = LoggingSubscriptionReminderFailures()

    @Bean fun subscriptionReminderMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
        settings: MailSettings,
    ): SubscriptionReminderMail = EmailSubscriptionReminderMail(mailer, notices, settings)

    @Bean fun subscriptionRequestMail(
        mailer: AfterCommitMailer,
        notices: MailNotices,
    ): SubscriptionRequestMail = EmailSubscriptionRequestMail(mailer, notices)

    @Bean fun subscriptionRequestAnnouncer(
        repository: SubscriptionRepository,
        directory: SubscriptionReminderDirectory,
        mail: SubscriptionRequestMail,
        notifications: com.diid.stayflow.subscription.application.port.outbound.SubscriptionRequestNotifications,
    ) = SubscriptionRequestAnnouncer(repository, directory, mail, notifications)

    @Bean fun enforceSubscriptionCapacity(
        work: SubscriptionUnitOfWork,
        repository: SubscriptionRepository,
        usage: com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage,
        clock: Clock,
    ): com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase =
        com.diid.stayflow.subscription.application.service
            .EnforceSubscriptionCapacityService(work, repository, usage, clock)

    @Bean fun coverNewProperty(
        work: SubscriptionUnitOfWork,
        repository: SubscriptionRepository,
        clock: Clock,
    ): com.diid.stayflow.subscription.application.port.inbound.CoverNewPropertyUseCase =
        com.diid.stayflow.subscription.application.service
            .CoverNewPropertyService(work, repository, clock)

    @Bean fun subscriptionUnitOfWork(manager: PlatformTransactionManager): SubscriptionUnitOfWork = SpringSubscriptionUnitOfWork(manager)

    @Bean fun subscriptionRepository(jdbc: JdbcTemplate): SubscriptionRepository = JdbcSubscriptionRepository(jdbc)

    @Bean fun subscriptionCatalog(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
    ) = SubscriptionCatalogService(work, access, repository)

    @Bean fun subscriptionPrices(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
    ) = SubscriptionPricesService(work, access, repository)

    @Bean fun manageSubscriptionPlans(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
    ) = com.diid.stayflow.subscription.application.service
        .ManageSubscriptionPlansService(work, access, repository)

    @Bean fun subscriptionComposer(
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
        ownerProperties: OwnerProperties,
    ) = SubscriptionComposer(access, repository, ownerProperties)

    @Bean fun selectSubscription(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
        composer: SubscriptionComposer,
        clock: Clock,
    ) = com.diid.stayflow.subscription.application.service
        .SelectSubscriptionService(work, access, repository, composer, clock)

    @Bean fun subscriptionRequestIds(
        work: SubscriptionUnitOfWork,
        repository: SubscriptionRepository,
    ): com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionRequestIdsUseCase =
        com.diid.stayflow.subscription.application.service
            .ReadSubscriptionRequestIdsService(work, repository)

    @Bean fun subscriptionRequests(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
        composer: SubscriptionComposer,
        announcer: SubscriptionRequestAnnouncer,
        clock: Clock,
    ): SubscriptionRequestsUseCase = SubscriptionRequestsService(work, access, repository, composer, announcer, clock)

    @Bean fun ownerSubscriptions(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
        clock: Clock,
    ) = com.diid.stayflow.subscription.application.service
        .OwnerSubscriptionsService(work, access, repository, clock)

    @Bean fun propertyEntitlements(
        work: SubscriptionUnitOfWork,
        repository: SubscriptionRepository,
        usage: com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage,
        clock: Clock,
    ) = com.diid.stayflow.subscription.application.service
        .ReadPropertyEntitlementsService(work, repository, usage, clock)

    @Bean fun subscriptionPaymentQrs(
        work: SubscriptionUnitOfWork,
        access: SubscriptionAccess,
        repository: SubscriptionRepository,
        clock: Clock,
    ) = PaymentQrService(work, access, repository, ImageIoPaymentQrNormalizer(), clock)
}
