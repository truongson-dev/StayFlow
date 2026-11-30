package com.diid.stayflow.task.domain.model

/** Names the existing reception routes: waiting SLA, an empty duty pool, and a held task returned to dispatch. */
enum class TaskRoutingReason(
    val code: String,
) {
    OVERDUE_UNCLAIMED("overdue_unclaimed"),
    NO_STAFF_ON_DUTY("no_staff_on_duty"),
    RELEASE("release"),
}
