package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Instant

/** The caller holds the task lock. History, BPMN and notification changes commit with the same task. */
class TaskDeferrals(
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
) {
    fun resume(
        task: Task,
        actor: TaskActor?,
        now: Instant,
        reason: String? = null,
    ): Task {
        if (task.deferral == null) return task
        val saved = tasks.save(task.resume(now))
        history.append(saved, actor, "resumed", reason?.let { mapOf("reason" to it) }.orEmpty(), previous = task)
        process.record(saved, TaskProcessStep.RESUMED, actor?.id, saved.ownerStaffId)
        when {
            saved.ownerStaffId != null -> broadcast.resumed(saved)
            saved.status == TaskStatus.ESCALATED_TO_RECEPTION -> broadcast.escalated(saved)
            else -> broadcast.available(saved, configuration.read(saved.accommodationId))
        }
        return saved
    }

    fun defer(
        task: Task,
        until: Instant,
        actor: TaskActor?,
        reason: String,
        now: Instant,
    ): Task {
        val current = if (task.deferral?.until?.let { !now.isBefore(it) } == true) resume(task, actor, now) else task
        val saved = tasks.save(current.defer(until, now))
        history.append(saved, actor, "deferred", mapOf("reason" to reason, "until" to until.toString()), previous = current)
        broadcast.cancel(saved)
        process.record(saved, TaskProcessStep.DEFERRED, actor?.id, saved.ownerStaffId)
        return saved
    }
}
