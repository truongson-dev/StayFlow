package com.diid.stayflow.notification.infrastructure.config

import com.diid.stayflow.notification.adapter.outbound.metrics.MicrometerPushDeliveryCounter
import com.diid.stayflow.notification.adapter.outbound.metrics.NotificationStreamMetrics
import com.diid.stayflow.notification.adapter.outbound.realtime.NotificationSseConnections
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class NotificationMetricsConfiguration {
    @Bean fun pushDeliveryCounter(metrics: OperationalMetrics): PushDeliveryCounter = MicrometerPushDeliveryCounter(metrics)

    @Bean fun notificationStreamMetrics(connections: NotificationSseConnections) = NotificationStreamMetrics(connections)
}
