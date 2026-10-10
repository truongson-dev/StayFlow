package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.result.TaskNotificationDeliveryPolicyResult
import com.diid.stayflow.task.domain.model.TaskStatus
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class ReadTaskNotificationDeliveryPolicyService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val access: TaskAccess,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
) : ReadTaskNotificationDeliveryPolicyUseCase {
    override fun execute(query: ReadTaskNotificationEligibilityQuery) =
        taskOperation {
            work.execute {
                val task = tasks.find(query.accommodationId, query.requestId)
                if (query.kind == "TASK_COMPLETED") {
                    TaskNotificationDeliveryPolicyResult(
                        task?.status == TaskStatus.COMPLETED &&
                            access.dispatchers(query.accommodationId).any { it.id == query.staffId },
                        null,
                    )
                } else if (task == null || task.terminal || task.deferral != null) {
                    TaskNotificationDeliveryPolicyResult(false, null)
                } else {
                    when (query.kind) {
                        "TASK_AVAILABLE", "TASK_REMINDER" -> {
                            if (task.ownerStaffId != null ||
                                task.status != TaskStatus.BROADCASTED
                            ) {
                                TaskNotificationDeliveryPolicyResult(false, null)
                            } else {
                                val sla = configuration.read(task.accommodationId)
                                val now = clock.instant()
                                val reminderAllowed =
                                    query.kind != "TASK_REMINDER" ||
                                        (task.remindedAt != null && sla.reminderDue(task.waitingSlaAnchor, now))
                                val eligible =
                                    !sla.escalationDue(task.waitingSlaAnchor, now) && reminderAllowed &&
                                        access.pool(task).any { it.id == query.staffId }
                                TaskNotificationDeliveryPolicyResult(eligible, sla.escalationAt(task.waitingSlaAnchor))
                            }
                        }

                        // An urgent task waits for a dispatcher from the start (REQ-03), any other once escalated.
                        "TASK_ESCALATED" -> {
                            TaskNotificationDeliveryPolicyResult(
                                task.ownerStaffId == null &&
                                    (task.status == TaskStatus.ESCALATED_TO_RECEPTION || task.category.urgent) &&
                                    access.dispatchers(task.accommodationId).any { it.id == query.staffId },
                                null,
                            )
                        }

                        // Reception hears a task came back, or its guest wrote (REQ-04), only while it still waits for someone.
                        "TASK_RELEASED", "TASK_GUEST_MESSAGE" -> {
                            TaskNotificationDeliveryPolicyResult(
                                task.ownerStaffId == null &&
                                    access.dispatchers(task.accommodationId).any { it.id == query.staffId },
                                null,
                            )
                        }

                        "TASK_PROCESSING_REMINDER", "TASK_PROCESSING_OVERDUE" -> {
                            val processing = task.processing
                            val overdue = query.kind == "TASK_PROCESSING_OVERDUE"
                            val active =
                                processing != null &&
                                    if (overdue) {
                                        processing.escalatedAt != null
                                    } else {
                                        processing.remindedAt != null && processing.escalatedAt == null &&
                                            clock.instant().isBefore(processing.deadlineAt) &&
                                            configuration.read(task.accommodationId).reminderEnabled
                                    }
                            val ownerEligible = task.ownerStaffId == query.staffId && access.eligible(task, query.staffId)
                            val hasEligibleOwner = task.ownerStaffId?.let { access.eligible(task, it) } ?: false
                            val dispatcherEligible =
                                (overdue || !hasEligibleOwner) &&
                                    access.dispatchers(task.accommodationId).any { it.id == query.staffId }
                            TaskNotificationDeliveryPolicyResult(
                                active && (ownerEligible || dispatcherEligible),
                                if (overdue) null else processing?.deadlineAt,
                            )
                        }

                        "TASK_ASSIGNED", "TASK_RESUMED" -> {
                            TaskNotificationDeliveryPolicyResult(
                                task.ownerStaffId == query.staffId &&
                                    access
                                        .pool(
                                            task,
                                            "task.task.complete",
                                        ).any { it.id == query.staffId },
                                null,
                            )
                        }

                        else -> {
                            TaskNotificationDeliveryPolicyResult(false, null)
                        }
                    }
                }
            }
        }
}
