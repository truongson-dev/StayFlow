package com.diid.stayflow.staff.domain.model

import com.diid.stayflow.staff.domain.exception.conflict
import com.diid.stayflow.staff.domain.exception.invalid
import java.time.Instant
import java.time.temporal.ChronoUnit

class WorkShift private constructor(
    val id: String,
    val accommodationId: String,
    val staffId: String,
    val startedAt: Instant,
    val expectedEndAt: Instant,
    val endedAt: Instant?,
    val endReason: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || staffId.isBlank()) invalid("Shift identifiers must not be blank")
        if (!expectedEndAt.isAfter(startedAt) || (endedAt != null && endedAt.isBefore(startedAt))) invalid("Invalid shift times")
    }

    fun activeAt(now: Instant) = endedAt == null && !now.isBefore(startedAt) && now.isBefore(expectedEndAt)

    fun close(
        now: Instant,
        expired: Boolean,
    ): WorkShift {
        if (now.isBefore(startedAt)) invalid("Cannot close a shift before it starts")
        if (expired && now.isBefore(expectedEndAt)) invalid("Cannot expire a shift before its deadline")
        return if (endedAt !=
            null
        ) {
            this
        } else {
            copy(
                endedAt =
                    if (expired ||
                        !now.isBefore(expectedEndAt)
                    ) {
                        expectedEndAt
                    } else {
                        maxOf(now, startedAt).truncatedTo(ChronoUnit.MICROS)
                    },
                endReason =
                    if (expired ||
                        !now.isBefore(expectedEndAt)
                    ) {
                        "EXPIRED"
                    } else {
                        "MANUAL"
                    },
                updatedAt = now.truncatedTo(ChronoUnit.MICROS),
            )
        }
    }

    /** Overtime pushes the due end back; it can be taken again before the new end, without a cap. */
    fun extend(
        minutes: Int,
        now: Instant,
    ): WorkShift {
        if (minutes !in EXTENSION_MINUTES) {
            invalid("Shift can be extended by 30, 60 or 120 minutes", "STAFF_SHIFT_EXTENSION_INVALID")
        }
        if (!activeAt(now)) conflict("Shift is not active", "STAFF_SHIFT_NOT_ACTIVE")
        return copy(
            expectedEndAt = expectedEndAt.plus(minutes.toLong(), ChronoUnit.MINUTES),
            updatedAt = maxOf(now.truncatedTo(ChronoUnit.MICROS), updatedAt),
        )
    }

    private fun copy(
        expectedEndAt: Instant = this.expectedEndAt,
        endedAt: Instant? = this.endedAt,
        endReason: String? = this.endReason,
        updatedAt: Instant = this.updatedAt,
    ) = WorkShift(id, accommodationId, staffId, startedAt, expectedEndAt, endedAt, endReason, createdAt, updatedAt)

    private fun state() = listOf(id, accommodationId, staffId, startedAt, expectedEndAt, endedAt, endReason, createdAt, updatedAt)

    override fun equals(other: Any?) = this === other || (other is WorkShift && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        val EXTENSION_MINUTES = setOf(30, 60, 120)
        const val MIN_DURATION_MINUTES = 60
        const val MAX_DURATION_MINUTES = 720
        const val DURATION_STEP_MINUTES = 30

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            staffId: String,
            startedAt: Instant,
            expectedEndAt: Instant,
            endedAt: Instant?,
            endReason: String?,
            createdAt: Instant,
            updatedAt: Instant,
        ) = WorkShift(id, accommodationId, staffId, startedAt, expectedEndAt, endedAt, endReason, createdAt, updatedAt)

        fun start(
            id: String,
            scope: String,
            staffId: String,
            hours: Int,
            now: Instant,
        ): WorkShift {
            if (hours !in setOf(4, 8, 12)) invalid("Shift duration must be 4, 8 or 12 hours", "STAFF_SHIFT_DURATION_INVALID")
            return startForMinutes(id, scope, staffId, hours * 60, now)
        }

        fun startForMinutes(
            id: String,
            scope: String,
            staffId: String,
            minutes: Int,
            now: Instant,
        ): WorkShift {
            if (minutes !in MIN_DURATION_MINUTES..MAX_DURATION_MINUTES || minutes % DURATION_STEP_MINUTES != 0) {
                invalid("Shift duration must be 60 to 720 minutes in 30-minute steps", "STAFF_SHIFT_DURATION_INVALID")
            }
            val startedAt = now.truncatedTo(ChronoUnit.MICROS)
            return WorkShift(
                id,
                scope,
                staffId,
                startedAt,
                startedAt.plus(minutes.toLong(), ChronoUnit.MINUTES),
                null,
                null,
                startedAt,
                startedAt,
            )
        }
    }
}
