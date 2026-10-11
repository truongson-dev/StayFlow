package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.WithdrawTaskCommand
import com.diid.stayflow.task.application.result.TaskResult

/** System call for inventory, which authorized the reception cancel; joins the caller's transaction. */
fun interface WithdrawTaskUseCase {
    fun execute(command: WithdrawTaskCommand): TaskResult
}
