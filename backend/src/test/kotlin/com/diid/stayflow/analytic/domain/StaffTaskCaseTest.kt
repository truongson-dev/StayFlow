package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.StaffTaskCase
import com.diid.stayflow.analytic.domain.model.StaffTaskProcess
import com.diid.stayflow.analytic.domain.model.StaffTaskStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class StaffTaskCaseTest {
    private val events = mutableListOf<ProcessEvent>()
    private val now = Instant.parse("2026-10-10T00:00:00Z")
    private var ids = 0

    @Test fun `processing observations retain one activity instance and cannot move paused work`() {
        step(StaffTaskStep.SUBMITTED)
        step(StaffTaskStep.CLAIMED, "worker")
        val active = events.last()
        for (signal in listOf(StaffTaskStep.PROCESSING_REMINDED, StaffTaskStep.PROCESSING_OVERDUE)) {
            val observed = step(signal, "worker", null).single()
            assertEquals(ProcessLifecycle.OBSERVE, observed.lifecycle)
            assertEquals(active.elementId, observed.elementId)
            assertEquals(active.elementInstanceId, observed.elementInstanceId)
            assertTrue(observed.incomingFlowIds.isEmpty())
            assertEquals("processing", observed.attributes["sla_phase"])
        }
        step(StaffTaskStep.RELEASED)
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.PROCESSING_OVERDUE) }
        step(StaffTaskStep.CLAIMED, "second")
        assertEquals(StaffTaskProcess.END, step(StaffTaskStep.COMPLETED).last().elementId)
    }

    @Test fun `dispatching paused work records manager reassignment but resumes with the actual worker`() {
        step(StaffTaskStep.SUBMITTED)
        step(StaffTaskStep.CLAIMED, "first", "first")
        val instance = events.last().elementInstanceId
        step(StaffTaskStep.RELEASED, actor = "first")
        val drafts = step(StaffTaskStep.ASSIGNED, "second", "manager")
        assertEquals(listOf(ProcessLifecycle.REASSIGN, ProcessLifecycle.RESUME), drafts.map { it.lifecycle })
        assertEquals("manager", drafts.first().actorId)
        assertEquals("second", drafts.first().attributes["assignee_id"])
        assertEquals("second", drafts.last().actorId)
        assertTrue(drafts.all { it.elementInstanceId == instance && it.incomingFlowIds.isEmpty() })
    }

    private fun step(
        step: StaffTaskStep,
        staff: String? = null,
        actor: String? = "desk",
    ) = StaffTaskCase
        .advance(
            events,
            step,
            "task",
            actor,
            staff,
            "previous",
            "checkout_finalized",
            { "instance-${++ids}" },
        ).also { drafts ->
            drafts.forEach {
                events +=
                    ProcessEvent.record(
                        "event-${events.size}",
                        "stayflow",
                        "hotel",
                        "0.1",
                        StaffTaskProcess.ID,
                        1,
                        "task",
                        events.size + 1,
                        it.elementId,
                        it.elementInstanceId,
                        it.lifecycle,
                        it.incomingFlowIds,
                        now,
                        it.actorId,
                        it.attributes,
                        now,
                    )
            }
        }

    @Test fun `cleaning survives shift-end return then reassignment and finishes the same activity`() {
        step(StaffTaskStep.SUBMITTED)
        step(StaffTaskStep.CLAIMED, "housekeeper")
        val instance = events.last().elementInstanceId
        val released = step(StaffTaskStep.RELEASED, actor = null).single()
        assertEquals(ProcessLifecycle.SUSPEND, released.lifecycle)
        assertEquals(instance, released.elementInstanceId)
        assertTrue(step(StaffTaskStep.REMINDED).isEmpty())
        assertTrue(step(StaffTaskStep.ESCALATED).isEmpty())
        val dispatched = step(StaffTaskStep.DISPATCHED, "second")
        assertEquals(listOf(ProcessLifecycle.REASSIGN, ProcessLifecycle.RESUME), dispatched.map { it.lifecycle })
        val resumed = dispatched.last()
        assertEquals(ProcessLifecycle.RESUME, resumed.lifecycle)
        assertEquals(instance, resumed.elementInstanceId)
        assertTrue(resumed.incomingFlowIds.isEmpty())
        assertEquals("second", resumed.actorId)
        val reassigned = step(StaffTaskStep.REASSIGNED, "third").single()
        assertEquals(instance, reassigned.elementInstanceId)
        assertEquals("third", reassigned.attributes["assignee_id"])
        assertEquals(StaffTaskProcess.END, step(StaffTaskStep.COMPLETED).last().elementId)
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.CLAIMED, "housekeeper") }
    }

    @Test fun `unassigned and paused work can be withdrawn without claiming completion`() {
        step(StaffTaskStep.SUBMITTED)
        assertEquals(ProcessLifecycle.PI_ABORT, step(StaffTaskStep.WITHDRAWN).single().lifecycle)
        events.clear()
        step(StaffTaskStep.SUBMITTED)
        step(StaffTaskStep.ASSIGNED, "housekeeper")
        step(StaffTaskStep.RELEASED)
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.COMPLETED) }
        assertEquals(ProcessLifecycle.PI_ABORT, step(StaffTaskStep.CANCELLED).single().lifecycle)
    }

    @Test fun `missing submission duplicate submission and claim without holder are rejected`() {
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.CLAIMED, "housekeeper") }
        step(StaffTaskStep.SUBMITTED)
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.SUBMITTED) }
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.CLAIMED) }
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.RELEASED) }
        assertThrows(AnalyticFailure::class.java) { step(StaffTaskStep.COMPLETED) }
    }
}
