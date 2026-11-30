package com.diid.stayflow.analytic.application.command

import java.time.Instant

/** Facts from an already-authorized task transition; no guest identity is implied. */
data class RecordStaffTaskProgressCommand(
    val accommodationId: String,
    val caseId: String,
    val step: String,
    val taskId: String,
    val actorId: String?,
    val occurredAt: Instant,
    val staffId: String?,
    val previousStaffId: String?,
    val origin: String,
)
