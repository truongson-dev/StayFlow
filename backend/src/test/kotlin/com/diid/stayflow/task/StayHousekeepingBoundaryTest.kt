package com.diid.stayflow.task

import com.diid.stayflow.booking.application.port.inbound.LockStayHousekeepingUseCase
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.result.BookingOperationFailureKind
import com.diid.stayflow.task.adapter.outbound.crosscontext.BookingTaskStayHousekeepingAdapter
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class StayHousekeepingBoundaryTest {
    @Test fun `changed stays are conflicts not service outages`() {
        for (reason in listOf("MOVED", "CHECKOUT")) {
            val adapter =
                BookingTaskStayHousekeepingAdapter(
                    LockStayHousekeepingUseCase { _, _, _ ->
                        throw BookingOperationException(
                            "BOOKING_INVALID_STATE",
                            BookingOperationFailureKind.CONFLICT,
                            "Changed",
                            mapOf("reason" to reason),
                        )
                    },
                )
            val failure = assertThrows<TaskOperationException> { adapter.requireWorkAllowed("hotel", "stay", "room") }
            assertEquals("TASK_STALE_VERSION", failure.code)
            assertEquals(TaskOperationFailureKind.CONFLICT, failure.kind)
        }
    }

    @Test fun `provider outages remain unavailable without leaking details`() {
        val adapter =
            BookingTaskStayHousekeepingAdapter(
                LockStayHousekeepingUseCase { _, _, _ ->
                    throw IllegalStateException("private provider diagnostics")
                },
            )
        val failure = assertThrows<TaskOperationException> { adapter.requireWorkAllowed("hotel", "stay", "room") }
        assertEquals("TASK_CONTEXT_UNAVAILABLE", failure.code)
        assertEquals(TaskOperationFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("Required context is unavailable", failure.message)
    }
}
