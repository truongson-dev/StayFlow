package com.diid.stayflow.shared.bootstrap.config
import com.diid.stayflow.communication.adapter.outbound.crosscontext.NotificationChannelMessageAdapter
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageNotifications
import com.diid.stayflow.notification.application.port.inbound.EnqueueChannelMessageNotificationUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class ChannelNotificationAdaptersConfiguration {
    @Bean fun channelMessageNotifications(notifications: EnqueueChannelMessageNotificationUseCase): ChannelMessageNotifications =
        NotificationChannelMessageAdapter(notifications)
}
