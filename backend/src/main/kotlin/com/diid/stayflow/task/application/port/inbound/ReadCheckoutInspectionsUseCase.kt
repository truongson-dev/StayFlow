package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.result.TaskOutcomeResult

fun interface ReadCheckoutInspectionsUseCase {
    fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ): Map<String, TaskOutcomeResult>
}
