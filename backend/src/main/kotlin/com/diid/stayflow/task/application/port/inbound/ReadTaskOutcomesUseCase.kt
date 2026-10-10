package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.TaskOutcomesQuery
import com.diid.stayflow.task.application.result.TaskOutcomeResult

/** Internal facts only; unknown or foreign task ids are absent from the result. */
fun interface ReadTaskOutcomesUseCase {
    fun execute(query: TaskOutcomesQuery): List<TaskOutcomeResult>
}
