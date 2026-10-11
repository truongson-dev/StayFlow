package com.diid.stayflow.task.domain.model

import com.diid.stayflow.task.domain.exception.invalid

/** What a task's process case is; analytic alone knows which BPMN process draws it. */
enum class TaskCaseKind(
    val code: String,
) {
    /** The case a guest started for a request. */
    GUEST_REQUEST("GUEST_REQUEST"),

    /** The checkout case of a room, which its inspection task reports into. */
    CHECKOUT("CHECKOUT"),

    /** The task's own work case; its id is the task id. */
    OWN_WORK("OWN_WORK"),
    ;

    companion object {
        fun parse(code: String) = entries.firstOrNull { it.code == code } ?: invalid("Invalid process case")
    }
}

/**
 * The server-owned process case a task reports its progress into: guest request, checkout inspection or internal work.
 */
data class TaskProcessLink(
    val kind: TaskCaseKind,
    val caseId: String,
) {
    init {
        if (caseId.isBlank()) invalid("Invalid process case")
    }

    companion object {
        /** Internal work owns a separate case; its ID is allocated by the server, never by a staff client. */
        fun staffTask(taskId: String) = TaskProcessLink(TaskCaseKind.OWN_WORK, taskId)

        /** Guests submit into a started case; staff clients cannot select their task case. */
        fun forCreation(
            guest: Boolean,
            caseId: String?,
        ): TaskProcessLink? {
            if (caseId == null) {
                if (guest) invalid("A guest request requires its process case")
                return null
            }
            if (!guest) invalid("Invalid process case")
            return TaskProcessLink(TaskCaseKind.GUEST_REQUEST, caseId)
        }

        /** A system caller may select its checkout case; otherwise the issuer creates a staff task case. */
        fun checkout(caseId: String?): TaskProcessLink? = caseId?.let { TaskProcessLink(TaskCaseKind.CHECKOUT, it) }
    }
}
