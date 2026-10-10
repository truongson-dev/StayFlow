package com.diid.stayflow.staff.application

import com.diid.stayflow.staff.application.port.outbound.StaffAuditEvent
import com.diid.stayflow.staff.application.service.WorkShiftLifecycle
import com.diid.stayflow.staff.domain.model.StaffActivity
import com.diid.stayflow.staff.domain.model.WorkShift
import com.diid.stayflow.staff.domain.port.outbound.StaffActivityRepository
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

class WorkShiftAuditTest {
    @Test
    fun `late manual stop remains an expiry and repeated close does not duplicate audit`() {
        val events = mutableListOf<StaffAuditEvent>()
        val shifts =
            object : WorkShiftRepository {
                override fun find(
                    scope: String,
                    staffId: String,
                    id: String?,
                    lock: Boolean,
                ): WorkShift? = null

                override fun due(
                    now: Instant,
                    limit: Int,
                ): List<WorkShift> = emptyList()

                override fun save(shift: WorkShift): WorkShift = shift
            }
        val activities =
            object : StaffActivityRepository {
                override fun append(activity: StaffActivity) = Unit

                override fun list(
                    scope: String,
                    staffId: String?,
                    from: Instant?,
                    until: Instant?,
                    beforeTime: Instant?,
                    beforeId: String?,
                    limit: Int,
                ): List<StaffActivity> = emptyList()
            }
        val flow = WorkShiftLifecycle(shifts, activities) { events.add(it) }
        val now = Instant.parse("2026-10-18T00:00:00Z")
        val shift = WorkShift.start("shift", "hotel", "staff", 4, now)
        val closed = flow.close(shift, now.plusSeconds(5 * 3600), false)
        flow.close(closed, now.plusSeconds(6 * 3600), false)
        assertEquals(1, events.size)
        assertEquals("staff.work_shift.expire", events.single().action)
        assertEquals("SYSTEM", events.single().actorType)
        assertEquals(null, events.single().actorId)
        assertEquals(shift.expectedEndAt, events.single().occurredAt)
    }
}
