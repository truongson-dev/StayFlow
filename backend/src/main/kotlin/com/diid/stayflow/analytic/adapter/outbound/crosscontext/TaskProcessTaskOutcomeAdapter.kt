package com.diid.stayflow.analytic.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcome
import com.diid.stayflow.analytic.application.port.outbound.ProcessTaskOutcomeReader
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.query.TaskOutcomesQuery

/** Reads terminal completion facts from Task, while analytic supplies only process-scoped candidate task ids. */
class TaskProcessTaskOutcomeAdapter(
    private val outcomes: ReadTaskOutcomesUseCase,
) : ProcessTaskOutcomeReader {
    override fun read(
        accommodationId: String,
        taskIds: Set<String>,
    ) = outcomes.execute(TaskOutcomesQuery(accommodationId, taskIds)).associate { task ->
        task.taskId to ProcessTaskOutcome(task.completedAt, task.completedByStaffId)
    }
}
