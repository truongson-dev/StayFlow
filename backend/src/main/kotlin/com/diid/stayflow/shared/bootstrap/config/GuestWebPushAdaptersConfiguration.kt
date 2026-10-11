package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadActiveGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.communication.adapter.outbound.crosscontext.NotificationGuestWebPushAdapter
import com.diid.stayflow.communication.application.port.inbound.ReadGuestPushTargetUseCase
import com.diid.stayflow.communication.application.port.outbound.GuestChannelMessageNotifications
import com.diid.stayflow.notification.adapter.outbound.crosscontext.AuthenticationGuestWebPushIdentity
import com.diid.stayflow.notification.adapter.outbound.crosscontext.AuthenticationGuestWebPushSessions
import com.diid.stayflow.notification.adapter.outbound.crosscontext.CommunicationGuestWebPushTargets
import com.diid.stayflow.notification.application.port.inbound.EnqueueGuestWebPushUseCase
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushIdentity
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSessions
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushTargets
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class GuestWebPushAdaptersConfiguration {
    @Bean fun guestWebPushIdentity(identity: ReadCurrentIdentityUseCase): GuestWebPushIdentity =
        AuthenticationGuestWebPushIdentity(
            identity,
        )

    @Bean fun guestWebPushSessions(sessions: ReadActiveGuestDeviceSessionUseCase): GuestWebPushSessions =
        AuthenticationGuestWebPushSessions(sessions)

    @Bean fun guestWebPushTargets(targets: ReadGuestPushTargetUseCase): GuestWebPushTargets = CommunicationGuestWebPushTargets(targets)

    @Bean fun guestChannelMessageNotifications(enqueue: EnqueueGuestWebPushUseCase): GuestChannelMessageNotifications =
        NotificationGuestWebPushAdapter(enqueue)
}
