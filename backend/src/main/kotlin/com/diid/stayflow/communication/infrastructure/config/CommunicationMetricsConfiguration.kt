package com.diid.stayflow.communication.infrastructure.config

import com.diid.stayflow.communication.adapter.outbound.metrics.MicrometerChatMessageCounter
import com.diid.stayflow.communication.adapter.outbound.metrics.MicrometerVoiceWakeCounter
import com.diid.stayflow.communication.adapter.outbound.metrics.VoiceRoomMetrics
import com.diid.stayflow.communication.application.port.outbound.ChatMessageCounter
import com.diid.stayflow.communication.application.port.outbound.VoiceWakeCounter
import com.diid.stayflow.shared.infrastructure.metrics.MetricsQueries
import com.diid.stayflow.shared.infrastructure.metrics.OperationalMetrics
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class CommunicationMetricsConfiguration {
    @Bean fun chatMessageCounter(metrics: OperationalMetrics): ChatMessageCounter = MicrometerChatMessageCounter(metrics)

    @Bean fun voiceWakeCounter(metrics: OperationalMetrics): VoiceWakeCounter = MicrometerVoiceWakeCounter(metrics)

    @Bean fun voiceRoomMetrics(jdbc: JdbcTemplate) = VoiceRoomMetrics(MetricsQueries.bounded(jdbc), Clock.systemUTC())
}
