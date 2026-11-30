package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.result.CheckoutInspectionTaskResult

/** System call without an actor; joins the caller's transaction and is idempotent per reservation. */
fun interface CreateCheckoutInspectionTaskUseCase {
    fun execute(command: CreateCheckoutInspectionTaskCommand): CheckoutInspectionTaskResult
}
