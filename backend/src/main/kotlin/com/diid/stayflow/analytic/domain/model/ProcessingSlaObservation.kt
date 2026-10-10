package com.diid.stayflow.analytic.domain.model

/** A deadline observation belongs to the running activity, not its waiting/claim path. */
object ProcessingSlaObservation {
    fun draft(
        elementId: String,
        instanceId: String,
        taskId: String,
        overdue: Boolean,
        staffId: String?,
    ) = ProcessEventDraft(
        elementId,
        instanceId,
        ProcessLifecycle.OBSERVE,
        emptyList(),
        null,
        buildMap<String, Any?> {
            put("task_id", taskId)
            put("observation_name", if (overdue) "processing_overdue" else "processing_reminded")
            put("sla_phase", "processing")
            staffId?.let { put("assignee_id", it) }
        },
    )
}
