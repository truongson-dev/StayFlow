package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.ChangeTaskDeferralCommand
import com.diid.stayflow.task.application.result.TaskResult

fun interface ChangeTaskDeferralUseCase {
    fun execute(command: ChangeTaskDeferralCommand): TaskResult
}
