package com.diid.stayflow.analytic.application.port.outbound

import java.time.Instant

/** A stretch a task stood paused: from its suspension to the resume; no end means it is still paused. */
data class StaffWorkPause(
    val from: Instant,
    val to: Instant?,
)

/** One stretch of work a person took on: from the step starting to it completing; no end means it is still open. */
data class StaffWorkInterval(
    val staffId: String,
    val taskId: String,
    val caseId: String,
    val processId: String,
    val elementId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
    /** Time the task stood paused; a paused task holds nobody's time. */
    val pauses: List<StaffWorkPause> = emptyList(),
)

fun interface StaffWorkSource {
    /** Work that overlapped [from, until), open or finished; the same record serves the live board and the history. */
    fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffWorkInterval>
}

/** A stretch a person was on shift; an open shift ends at its planned end. */
data class StaffShift(
    val staffId: String,
    val startedAt: Instant,
    val endsAt: Instant,
)

fun interface StaffShiftSource {
    /** Shifts that overlapped [from, until), closed or open. */
    fun read(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StaffShift>
}
