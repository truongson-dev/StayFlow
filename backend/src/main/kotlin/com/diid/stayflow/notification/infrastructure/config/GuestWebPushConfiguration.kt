package com.diid.stayflow.notification.infrastructure.config

import com.diid.stayflow.notification.adapter.inbound.scheduling.GuestWebPushSchedules
import com.diid.stayflow.notification.adapter.outbound.persistence.JdbcGuestWebPushRepository
import com.diid.stayflow.notification.adapter.outbound.security.AesGcmGuestWebPushSecrets
import com.diid.stayflow.notification.adapter.outbound.webpush.GuestWebPushValidator
import com.diid.stayflow.notification.adapter.outbound.webpush.JdkGuestWebPushTransport
import com.diid.stayflow.notification.application.port.inbound.DispatchGuestWebPushUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestWebPushUseCase
import com.diid.stayflow.notification.application.port.inbound.GuestWebPushUseCases
import com.diid.stayflow.notification.application.port.inbound.RevokeGuestWebPushSessionUseCase
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushBinding
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushDeliveryResult
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSecretsPort
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSessions
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSettings
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTransportPort
import com.diid.stayflow.notification.application.port.outbound.NotificationSubscription
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.application.service.DispatchGuestWebPushService
import com.diid.stayflow.notification.application.service.EnqueueGuestWebPushService
import com.diid.stayflow.notification.application.service.GuestWebPushService
import com.diid.stayflow.notification.application.service.RevokeGuestWebPushSessionService
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import com.zerodeplibs.webpush.VAPIDKeyPairs
import com.zerodeplibs.webpush.key.PrivateKeySources
import com.zerodeplibs.webpush.key.PublicKeySources
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.net.URI
import java.time.Clock
import java.util.Base64

@Configuration(proxyBeanMethods = false)
class GuestWebPushConfiguration {
    @Bean fun guestWebPushSettings(
        @Value("\${notification.guest-web-push.enabled:false}") enabled: Boolean,
        @Value("\${notification.guest-web-push.vapid-public-key:}") publicKey: String,
    ) = GuestWebPushSettings(enabled, publicKey.takeIf { enabled })

    @Bean fun guestWebPushRepository(jdbc: JdbcTemplate): GuestWebPushRepository = JdbcGuestWebPushRepository(jdbc)

    @Bean fun guestWebPushValidator() = GuestWebPushValidator()

    @Bean fun guestWebPushSecrets(
        settings: GuestWebPushSettings,
        validator: GuestWebPushValidator,
        @Value("\${notification.guest-web-push.encryption-key:}") encryptionKey: String,
    ): GuestWebPushSecretsPort {
        if (!settings.enabled) {
            return object : GuestWebPushSecretsPort {
                override fun fingerprint(subscription: GuestWebPushSubscription): String = error("Guest push is disabled")

                override fun validate(subscription: GuestWebPushSubscription): Unit = error("Guest push is disabled")

                override fun encrypt(
                    subscription: GuestWebPushSubscription,
                    binding: GuestWebPushBinding,
                ): String = error("Guest push is disabled")

                override fun decrypt(
                    encrypted: String,
                    binding: GuestWebPushBinding,
                ): GuestWebPushSubscription = error("Guest push is disabled")
            }
        }
        return try {
            AesGcmGuestWebPushSecrets(Base64.getDecoder().decode(encryptionKey), validator)
        } catch (
            _: Exception,
        ) {
            error("Guest push encryption key configuration is invalid")
        }
    }

    @Bean fun guestWebPushTransport(
        settings: GuestWebPushSettings,
        validator: GuestWebPushValidator,
        @Value("\${notification.guest-web-push.vapid-private-key:}") privateKey: String,
        @Value("\${notification.guest-web-push.vapid-subject:}") subject: String,
    ): GuestWebPushTransportPort {
        if (!settings.enabled) {
            return object : GuestWebPushTransportPort {
                override fun send(
                    subscription: GuestWebPushSubscription,
                    payload: ByteArray,
                ) = GuestWebPushDeliveryResult.PERMANENT_FAILURE
            }
        }
        return try {
            val uri = URI(subject)
            require(
                (uri.scheme == "mailto" && !uri.schemeSpecificPart.isNullOrBlank()) || (uri.scheme == "https" && !uri.host.isNullOrBlank()),
            )
            val keys =
                VAPIDKeyPairs.of(
                    PrivateKeySources.ofPKCS8Bytes(Base64.getDecoder().decode(privateKey)),
                    PublicKeySources.ofUncompressedBytes(Base64.getUrlDecoder().decode(requireNotNull(settings.applicationServerKey))),
                )
            JdkGuestWebPushTransport(keys, subject, validator)
        } catch (_: Exception) {
            error("Guest push VAPID configuration is invalid")
        }
    }

    @Bean fun guestWebPushUseCases(
        repository: GuestWebPushRepository,
        work: NotificationUnitOfWork,
        sessions: GuestWebPushSessions,
        targets: GuestWebPushTargets,
        secrets: GuestWebPushSecretsPort,
        settings: GuestWebPushSettings,
        subscription: NotificationSubscription,
        clock: Clock,
    ): GuestWebPushUseCases = GuestWebPushService(repository, work, sessions, targets, secrets, settings, subscription, clock)

    @Bean fun enqueueGuestWebPush(
        repository: GuestWebPushRepository,
        work: NotificationUnitOfWork,
        settings: GuestWebPushSettings,
        clock: Clock,
    ): EnqueueGuestWebPushUseCase = EnqueueGuestWebPushService(repository, work, settings, clock)

    @Bean fun revokeGuestWebPushSession(
        repository: GuestWebPushRepository,
        work: NotificationUnitOfWork,
    ): RevokeGuestWebPushSessionUseCase = RevokeGuestWebPushSessionService(repository, work)

    @Bean fun dispatchGuestWebPush(
        repository: GuestWebPushRepository,
        work: NotificationUnitOfWork,
        sessions: GuestWebPushSessions,
        targets: GuestWebPushTargets,
        secrets: GuestWebPushSecretsPort,
        transport: GuestWebPushTransportPort,
        settings: GuestWebPushSettings,
        clock: Clock,
        metrics: PushDeliveryCounter,
    ): DispatchGuestWebPushUseCase =
        DispatchGuestWebPushService(repository, work, sessions, targets, secrets, transport, settings, clock, metrics)

    @Bean fun guestWebPushScheduler() =
        org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler().apply {
            poolSize = 1
            setThreadNamePrefix("guest-web-push-")
        }

    @Bean fun guestWebPushSchedules(
        dispatch: DispatchGuestWebPushUseCase,
        @Value("\${notification.runtime.scheduling-enabled}") enabled: Boolean,
    ) = GuestWebPushSchedules(dispatch, enabled)
}
