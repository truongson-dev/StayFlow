package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.CancelCheckoutInspectionsCommand

/** System call for booking's cancelled checkout (B73); joins the caller's transaction and answers how many were cancelled. */
fun interface CancelCheckoutInspectionsUseCase {
    fun execute(command: CancelCheckoutInspectionsCommand): Int
}
