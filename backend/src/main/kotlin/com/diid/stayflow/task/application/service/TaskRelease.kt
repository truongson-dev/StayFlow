package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * Why a held task went back: the holder, reception, the shift-ending prompt or the shift-end sweep. `dispatcher` also
 * marks the guest request reception closed with its own reason.
 */
enum class TaskReleaseTrigger(
    val code: String,
) {
    SELF("self"),
    DISPATCHER("dispatcher"),
    SHIFT_ENDING("shift_ending"),
    SHIFT_ENDED("shift_ended"),
    ACCESS_REVOKED("access_revoked"),
}

/**
 * Hands a locked, held task back inside the caller's transaction: it rejoins the claim pool or reception's queue,
 * the transition is logged, and reception hears about it unless reception released it itself.
 */
class TaskRelease(
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
    private val clock: Clock,
) {
    fun release(
        task: Task,
        actor: TaskActor?,
        trigger: TaskReleaseTrigger,
        reason: String?,
    ): Task {
        val sla = configuration.read(task.accommodationId)
        // The domain rejects an unheld task first, so the holder below always exists.
        val released = task.release(clock.instant(), sla)
        val holder = requireNotNull(task.ownerStaffId)
        val saved = tasks.save(released)
        if (saved.deferral != null) {
            broadcast.cancel(saved)
        } else if (saved.status == TaskStatus.ESCALATED_TO_RECEPTION) {
            broadcast.escalated(saved)
        } else {
            broadcast.cancel(saved)
            broadcast.available(saved, sla)
        }
        if (trigger != TaskReleaseTrigger.DISPATCHER) broadcast.released(saved)
        history.append(
            saved,
            actor,
            "release",
            mapOf("fromStaffId" to holder, "trigger" to trigger.code) + reason?.let { mapOf("reason" to it) }.orEmpty(),
            previous = task,
            routingReason = TaskRoutingReason.RELEASE.takeIf { saved.status == TaskStatus.ESCALATED_TO_RECEPTION },
        )
        process.record(saved, TaskProcessStep.RELEASED, actor?.id, previousStaffId = holder)
        return saved
    }
}
