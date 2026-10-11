package com.diid.stayflow.communication.adapter.inbound.scheduling

import com.diid.stayflow.communication.application.port.inbound.PulseCommunicationStreamsUseCase
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
class CommunicationStreamHeartbeatScheduler(
    private val pulse: PulseCommunicationStreamsUseCase,
) {
    @Scheduled(fixedDelayString = "\${communication.stream-heartbeat-ms:10000}")
    fun heartbeat() = pulse.execute()
}
