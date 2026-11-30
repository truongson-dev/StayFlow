package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.OpenTaskFactsQuery
import com.diid.stayflow.task.application.result.OpenTaskFactsResult

/**
 * System read for reporting: open tasks (not `completed`, `cancelled_by_guest` or `cancelled_by_reception`) of one
 * accommodation counted per category, and the oldest open tasks of the stale categories created before `staleBefore`;
 * with `openAt`, those still open at that instant: not closed now, or closed (`complete`, `cancel`, `withdraw`) after
 * it. No actor; joins the caller's transaction.
 */
fun interface ReadOpenTaskFactsUseCase {
    fun execute(query: OpenTaskFactsQuery): OpenTaskFactsResult
}
