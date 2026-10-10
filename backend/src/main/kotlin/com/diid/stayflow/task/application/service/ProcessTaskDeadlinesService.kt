package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ProcessTaskDeadlinesUseCase
import com.diid.stayflow.task.application.port.outbound.TaskDeadlineFailures
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.TaskDeadlineCursor
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class ProcessTaskDeadlinesService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val failures: TaskDeadlineFailures,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
    private val deferrals: TaskDeferrals,
    private val escalation: TaskEscalation,
) : ProcessTaskDeadlinesUseCase {
    private var cursor: TaskDeadlineCursor? = null

    /** Scan a bounded, rotating page, including not-yet-due tasks so one hotel's SLA cannot starve another. */
    @Synchronized override fun execute(): Int {
        val candidates =
            taskOperation {
                work.execute {
                    val page = tasks.deadlineCandidates(cursor, 100)
                    if (page.isEmpty() && cursor != null) tasks.deadlineCandidates(null, 100) else page
                }
            }
        cursor = if (candidates.size == 100) candidates.last().cursor else null
        var processed = 0
        for ((scope, scopedCandidates) in candidates.groupBy { it.accommodationId }) {
            val snapshot =
                try {
                    work.execute { configuration.read(scope) }
                } catch (failure: Exception) {
                    failures.report(scopedCandidates.first().taskId, failure)
                    continue
                }
            val observedAt = clock.instant()
            for (candidate in scopedCandidates) {
                val deferredUntil = candidate.deferredUntil
                if (deferredUntil != null && observedAt.isBefore(deferredUntil)) continue
                val resumeDue = deferredUntil != null
                val processingDue =
                    candidate.processing?.let {
                        it.escalationDue(observedAt) || (snapshot.reminderEnabled && it.reminderDue(observedAt))
                    } ?: false
                if (!resumeDue && !processingDue && !snapshot.escalationDue(candidate.waitingSlaAnchor, observedAt) &&
                    !(candidate.remindedAt == null && snapshot.reminderDue(candidate.waitingSlaAnchor, observedAt))
                ) {
                    continue
                }
                try {
                    val changed =
                        work.execute transaction@{
                            val task = tasks.find(scope, candidate.taskId, true) ?: return@transaction false
                            if (task.terminal) return@transaction false
                            // Re-read after obtaining the task lock; the discovery page never authorizes a mutation.
                            val sla = configuration.read(scope)
                            val now = clock.instant()
                            task.deferral?.let {
                                if (now.isBefore(it.until)) return@transaction false
                                deferrals.resume(task, null, now)
                                return@transaction true
                            }
                            val processing = task.processing
                            if (task.inProgress && processing != null &&
                                (processing.escalationDue(now) || (sla.reminderEnabled && processing.reminderDue(now)))
                            ) {
                                val overdue = processing.escalationDue(now)
                                val saved = tasks.save(task.processingAlert(now, overdue))
                                history.append(saved, null, if (overdue) "processing_overdue" else "processing_reminded")
                                broadcast.processing(saved, overdue)
                                process.record(
                                    saved,
                                    if (overdue) TaskProcessStep.PROCESSING_OVERDUE else TaskProcessStep.PROCESSING_REMINDED,
                                    null,
                                    saved.ownerStaffId,
                                )
                                return@transaction true
                            }
                            if (task.ownerStaffId != null || task.status != TaskStatus.BROADCASTED) return@transaction false
                            if (sla.escalationDue(task.waitingSlaAnchor, now)) {
                                escalation.escalate(
                                    task.escalate(now, sla),
                                    TaskRoutingReason.OVERDUE_UNCLAIMED,
                                    sla.escalationMinutes,
                                )
                            } else if (task.remindedAt == null && sla.reminderDue(task.waitingSlaAnchor, now)) {
                                val saved = tasks.save(task.remind(now, sla))
                                history.append(saved, null, "reminded")
                                broadcast.available(saved, sla, true)
                                process.record(saved, TaskProcessStep.REMINDED, null)
                            } else {
                                return@transaction false
                            }
                            true
                        }
                    if (changed) processed++
                } catch (failure: Exception) {
                    failures.report(candidate.taskId, failure)
                }
            }
        }
        return processed
    }
}
