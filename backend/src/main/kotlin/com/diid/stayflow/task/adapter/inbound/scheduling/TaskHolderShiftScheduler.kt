package com.diid.stayflow.task.adapter.inbound.scheduling

import com.diid.stayflow.task.application.port.inbound.ProcessTaskHoldersUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["task.holders.enabled"], havingValue = "true", matchIfMissing = true)
class TaskHolderShiftScheduler(
    private val process: ProcessTaskHoldersUseCase,
) {
    @Scheduled(fixedDelayString = "\${task.holders.delay-ms:10000}")
    fun run() {
        process.execute()
    }
}
