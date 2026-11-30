package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.MoveStayTasksCommand

/** System call for booking's room move (B39); joins the caller's transaction and answers how many tasks moved. */
fun interface MoveStayTasksUseCase {
    fun execute(command: MoveStayTasksCommand): Int
}
