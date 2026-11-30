package com.diid.stayflow.communication.adapter.inbound.scheduling

import com.diid.stayflow.communication.application.port.inbound.ReconcileVoiceUseCase
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled

class CommunicationRuntimeSchedules(
    private val voice: ReconcileVoiceUseCase,
    private val enabled: Boolean,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(scheduler = "communicationRuntimeScheduler", fixedDelayString = "\${communication.voice.reconcile-delay-ms:5000}")
    fun voice() {
        if (enabled) {
            try {
                voice.execute()
            } catch (e: Exception) {
                log.warn("Voice reconciliation will retry: {}", e.javaClass.simpleName)
            }
        }
    }
}
