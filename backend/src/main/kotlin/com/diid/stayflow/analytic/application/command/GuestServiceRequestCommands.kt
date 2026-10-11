package com.diid.stayflow.analytic.application.command

import java.time.Instant

data class StartGuestServiceRequestCommand(
    val accommodationId: String,
)

/**
 * A business transition of a task linked to a guest service request case; the case alone names the process and the
 * definition version it follows. [step] is a GuestServiceRequestStep code;
 * [actorId] is who acted (the guest reservation or staff), [staffId] the assignee, [category] the submitted category and
 * [previousStaffId] who held the task before a release or reassignment.
 */
data class RecordGuestServiceRequestProgressCommand(
    val accommodationId: String,
    val caseId: String,
    val step: String,
    val taskId: String,
    val actorId: String?,
    val occurredAt: Instant,
    val staffId: String? = null,
    val category: String? = null,
    val previousStaffId: String? = null,
    /** Server fact: the task was eligible for assignment from this time; absent when not evidenced. */
    val taskReadyAt: Instant? = null,
)
