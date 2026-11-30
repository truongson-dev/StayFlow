package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire

/** Staff-created work and system cleaning have no guest-entry or guest-notification steps. */
object StaffTaskProcess {
    const val ID = "Process_StaffTask"
    const val VERSION = 1
    const val START = "StartEvent_TaskCreated"
    const val WAIT = "Task_AwaitAssignee"
    const val PERFORM = "Task_PerformWork"
    const val END = "EndEvent_WorkCompleted"
}

enum class StaffTaskStep {
    SUBMITTED,
    REMINDED,
    ESCALATED,
    PROCESSING_REMINDED,
    PROCESSING_OVERDUE,
    CLAIMED,
    ASSIGNED,
    DISPATCHED,
    COMPLETED,
    CANCELLED,
    WITHDRAWN,
    RELEASED,
    REASSIGNED,
    DEFERRED,
    RESUMED,
    STAY_ENDED,
    ;

    companion object {
        fun parse(code: String): StaffTaskStep {
            val step = entries.firstOrNull { it.name.lowercase() == code }
            analyticRequire(step != null, AnalyticFailureKind.INVALID_INPUT, "Unknown staff task transition")
            return step!!
        }
    }
}

/** Replays immutable execution facts; a release pauses the existing activity instance instead of inventing a new path. */
object StaffTaskCase {
    fun advance(
        history: List<ProcessEvent>,
        step: StaffTaskStep,
        taskId: String,
        actorId: String?,
        staffId: String?,
        previousStaffId: String?,
        origin: String,
        newId: () -> String,
    ): List<ProcessEventDraft> {
        val attributes =
            buildMap<String, Any?> {
                put("task_id", taskId)
                put("origin", origin)
                staffId?.let { put("assignee_id", it) }
                previousStaffId?.let { put("from_staff_id", it) }
            }

        fun fact(
            node: String,
            instance: String,
            lifecycle: ProcessLifecycle,
            flow: String? = null,
            performedBy: String? = actorId,
        ) = ProcessEventDraft(node, instance, lifecycle, listOfNotNull(flow), performedBy, attributes)
        if (step == StaffTaskStep.SUBMITTED) {
            analyticRequire(history.isEmpty(), AnalyticFailureKind.CONFLICT, "Staff task case already exists")
            return listOf(
                fact(StaffTaskProcess.START, newId(), ProcessLifecycle.COMPLETE),
                fact(StaffTaskProcess.WAIT, newId(), ProcessLifecycle.START, "Flow_CreatedToAwait"),
            )
        }
        val last = history.lastOrNull()
        analyticRequire(last != null, AnalyticFailureKind.CONFLICT, "Staff task case has not started")
        analyticRequire(
            last!!.attributes["task_id"] == taskId && last.elementId != StaffTaskProcess.END && last.lifecycle != ProcessLifecycle.PI_ABORT,
            AnalyticFailureKind.CONFLICT,
            "Staff task case is closed or belongs to another task",
        )
        val waiting = last.elementId == StaffTaskProcess.WAIT
        val paused = last.elementId == StaffTaskProcess.PERFORM && last.lifecycle == ProcessLifecycle.SUSPEND
        val performing = last.elementId == StaffTaskProcess.PERFORM && !paused

        fun requirePosition(valid: Boolean) = analyticRequire(valid, AnalyticFailureKind.CONFLICT, "Invalid staff task process position")
        return when (step) {
            StaffTaskStep.PROCESSING_REMINDED, StaffTaskStep.PROCESSING_OVERDUE -> {
                requirePosition(performing)
                listOf(
                    ProcessingSlaObservation.draft(
                        last.elementId,
                        last.elementInstanceId,
                        taskId,
                        step == StaffTaskStep.PROCESSING_OVERDUE,
                        staffId,
                    ),
                )
            }

            StaffTaskStep.CLAIMED, StaffTaskStep.ASSIGNED, StaffTaskStep.DISPATCHED -> {
                requirePosition((waiting || paused) && !staffId.isNullOrBlank())
                if (paused) {
                    buildList {
                        if (step != StaffTaskStep.CLAIMED) {
                            add(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.REASSIGN))
                        }
                        add(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.RESUME, performedBy = staffId))
                    }
                } else {
                    listOf(
                        fact(last.elementId, last.elementInstanceId, ProcessLifecycle.COMPLETE),
                        fact(StaffTaskProcess.PERFORM, newId(), ProcessLifecycle.START, "Flow_AwaitToPerform"),
                    )
                }
            }

            StaffTaskStep.RELEASED -> {
                requirePosition(performing || paused)
                if (paused) emptyList() else listOf(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.SUSPEND))
            }

            StaffTaskStep.DEFERRED -> {
                requirePosition(waiting || performing || paused)
                if (last.lifecycle == ProcessLifecycle.SUSPEND) {
                    emptyList()
                } else {
                    listOf(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.SUSPEND))
                }
            }

            StaffTaskStep.RESUMED -> {
                requirePosition(last.lifecycle == ProcessLifecycle.SUSPEND)
                // A shift-end release during a deferral leaves unowned work paused until someone claims it.
                if (waiting || !staffId.isNullOrBlank()) {
                    listOf(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.RESUME))
                } else {
                    emptyList()
                }
            }

            StaffTaskStep.REASSIGNED -> {
                requirePosition(performing && !staffId.isNullOrBlank())
                listOf(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.REASSIGN))
            }

            StaffTaskStep.COMPLETED -> {
                requirePosition(performing)
                listOf(
                    fact(last.elementId, last.elementInstanceId, ProcessLifecycle.COMPLETE),
                    fact(StaffTaskProcess.END, newId(), ProcessLifecycle.COMPLETE, "Flow_PerformToEnd"),
                )
            }

            StaffTaskStep.CANCELLED, StaffTaskStep.WITHDRAWN, StaffTaskStep.STAY_ENDED -> {
                listOf(fact(last.elementId, last.elementInstanceId, ProcessLifecycle.PI_ABORT))
            }

            // SLA notifications do not move work out of the unassigned/returned state.
            StaffTaskStep.REMINDED, StaffTaskStep.ESCALATED -> {
                requirePosition(waiting || paused)
                emptyList()
            }

            StaffTaskStep.SUBMITTED -> {
                error("Submission handled above")
            }
        }
    }
}
