package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.outbound.FinanceTasks
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.query.TaskOutcomesQuery

class TaskFinanceAdapter(
    private val outcomes: ReadTaskOutcomesUseCase,
) : FinanceTasks {
    override fun categories(
        accommodationId: String,
        taskIds: Set<String>,
    ): Map<String, String> =
        financeContext {
            outcomes.execute(TaskOutcomesQuery(accommodationId, taskIds)).associate { it.taskId to it.category }
        }
}
