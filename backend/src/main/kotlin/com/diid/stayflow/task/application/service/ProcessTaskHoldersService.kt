package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ProcessTaskHoldersUseCase
import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskHolderFailures
import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.TaskDeadlineCursor
import com.diid.stayflow.task.domain.model.TaskHolderCandidate
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Keeps held tasks from stranding with a holder who left. A holder whose shift ends within [warningLead] is warned once
 * per shift end; once the holder is off duty or cannot complete tasks, each task goes back on its
 * own, re-checked under the task lock. A failure is reported and retried on the next pass; it never blocks a shift.
 */
class ProcessTaskHoldersService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val directory: TaskStaffDirectory,
    private val authorization: TaskAuthorization,
    private val notifications: TaskNotifications,
    private val release: TaskRelease,
    private val failures: TaskHolderFailures,
    private val clock: Clock,
    private val warningLead: Duration = Duration.ofMinutes(15),
) : ProcessTaskHoldersUseCase {
    private var cursor: TaskDeadlineCursor? = null

    /** Warning events already enqueued by this instance, by shift end; the inbox ignores a repeat, this spares the write. */
    private val warned = mutableMapOf<String, Instant>()

    @Synchronized override fun execute(): Int {
        val candidates =
            taskOperation {
                work.execute {
                    val page = tasks.holderCandidates(cursor, PAGE)
                    if (page.isEmpty() && cursor != null) tasks.holderCandidates(null, PAGE) else page
                }
            }
        cursor = if (candidates.size == PAGE) candidates.last().cursor else null
        warned.values.removeIf { it.isBefore(clock.instant()) }
        var processed = 0
        for ((scope, scoped) in candidates.groupBy { it.accommodationId }) {
            val (onDuty, grants) =
                try {
                    work.execute {
                        directory.onDuty(scope, clock.instant()).associateBy { it.id } to
                            authorization.access(scope, scoped.map { it.ownerStaffId }.toSet())
                    }
                } catch (failure: Exception) {
                    failures.report(scoped.first().taskId, failure)
                    continue
                }
            for ((holder, held) in scoped.groupBy { it.ownerStaffId }) {
                val staff = onDuty[holder]
                if (staff == null || grants[holder]?.permissions?.contains("task.task.complete") != true) {
                    held.forEach { if (releaseIneligible(it)) processed++ }
                } else {
                    staff.shiftEndsAt?.let { warn(scope, holder, it) }
                }
            }
        }
        return processed
    }

    private fun warn(
        scope: String,
        staffId: String,
        endsAt: Instant,
    ) {
        if (Duration.between(clock.instant(), endsAt) > warningLead) return
        val event = "$staffId:WORK_SHIFT_ENDING:${endsAt.toEpochMilli()}"
        if (event in warned) return
        try {
            work.execute {
                val count = tasks.held(scope, staffId).size
                if (count > 0) notifications.shiftEnding(scope, staffId, event, endsAt, count)
            }
            warned[event] = endsAt
        } catch (failure: Exception) {
            failures.report(staffId, failure)
        }
    }

    private fun releaseIneligible(candidate: TaskHolderCandidate) =
        try {
            work.execute transaction@{
                val task = tasks.find(candidate.accommodationId, candidate.taskId, true) ?: return@transaction false
                if (task.ownerStaffId != candidate.ownerStaffId ||
                    task.status !in setOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED)
                ) {
                    return@transaction false
                }
                // Re-read both duty and permissions under the task lock: either may have changed since paging.
                val onDuty = directory.onDuty(task.accommodationId, clock.instant()).any { it.id == task.ownerStaffId }
                val permission = authorization.access(task.accommodationId, setOf(candidate.ownerStaffId))[candidate.ownerStaffId]
                val canComplete = permission?.permissions?.contains("task.task.complete") == true
                if (onDuty && canComplete) return@transaction false
                val trigger = if (onDuty) TaskReleaseTrigger.ACCESS_REVOKED else TaskReleaseTrigger.SHIFT_ENDED
                release.release(task, null, trigger, null)
                true
            }
        } catch (failure: Exception) {
            failures.report(candidate.taskId, failure)
            false
        }

    private companion object {
        const val PAGE = 100
    }
}
