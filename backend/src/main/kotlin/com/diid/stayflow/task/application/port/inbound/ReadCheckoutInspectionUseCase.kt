package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.CheckoutInspectionQuery
import com.diid.stayflow.task.application.result.TaskOutcomeResult

/** Trusted internal read of the latest live inspection for one stay; never creates work. */
fun interface ReadCheckoutInspectionUseCase {
    fun execute(query: CheckoutInspectionQuery): TaskOutcomeResult?
}
