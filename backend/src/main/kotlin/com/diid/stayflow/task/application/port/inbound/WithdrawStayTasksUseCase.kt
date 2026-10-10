package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.WithdrawStayTasksCommand

/** System call for every end of a booking stay (checkout or reversed check-in); joins the caller's transaction, answers how many. */
fun interface WithdrawStayTasksUseCase {
    fun execute(command: WithdrawStayTasksCommand): Int
}
