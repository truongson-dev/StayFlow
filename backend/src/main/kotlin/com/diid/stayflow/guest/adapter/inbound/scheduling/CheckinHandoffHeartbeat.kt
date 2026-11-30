package com.diid.stayflow.guest.adapter.inbound.scheduling

import com.diid.stayflow.guest.application.port.inbound.PulseCheckinHandoffsUseCase
import org.springframework.scheduling.annotation.Scheduled

class CheckinHandoffHeartbeat(
    private val pulse: PulseCheckinHandoffsUseCase,
) {
    @Scheduled(fixedDelayString = "\${guest.handoff.heartbeat-delay-ms:15000}")
    fun pulse() = pulse.execute()
}
