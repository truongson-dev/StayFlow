package com.diid.stayflow.task.adapter.inbound.scheduling

import com.diid.stayflow.task.application.port.inbound.ProcessTaskDeadlinesUseCase
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
@ConditionalOnProperty(name = ["task.deadlines.enabled"], havingValue = "true", matchIfMissing = true)
class TaskDeadlineScheduler(
    private val process: ProcessTaskDeadlinesUseCase,
) {
    @Scheduled(fixedDelayString = "\${task.deadlines.delay-ms:10000}")
    fun run() {
        process.execute()
    }
}
