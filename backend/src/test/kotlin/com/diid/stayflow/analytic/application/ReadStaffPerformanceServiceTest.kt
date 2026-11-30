package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticIdentity
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffDirectory
import com.diid.stayflow.analytic.application.port.outbound.ProcessStaffFact
import com.diid.stayflow.analytic.application.port.outbound.StaffShift
import com.diid.stayflow.analytic.application.port.outbound.StaffShiftSource
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkInterval
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkPause
import com.diid.stayflow.analytic.application.port.outbound.StaffWorkSource
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ReadStaffPerformanceService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ReadStaffPerformanceServiceTest {
    private val now = Instant.parse("2026-10-26T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val staff =
        listOf(
            ProcessStaffFact("busy", "An", true, now.minusSeconds(3 * 3600), now.plusSeconds(3600), listOf("HOUSEKEEPER")),
            ProcessStaffFact("quiet", "Bình", true, now.minusSeconds(3600), now.plusSeconds(3600), listOf("RECEPTIONIST")),
            ProcessStaffFact("gone", "Chi", false, null, null, listOf("RECEPTIONIST")),
            ProcessStaffFact("never", "Dung", false, null, null, listOf("MANAGER")),
        )
    private var allowed = true
    private val work = mutableListOf<StaffWorkInterval>()
    private val shifts = mutableListOf<StaffShift>()

    private fun service() =
        ReadStaffPerformanceService(
            AnalyticIdentity { AnalyticActor("OWNER", "owner", "hotel") },
            AnalyticAuthorization { _, _, _ ->
                if (!allowed) {
                    throw com.diid.stayflow.analytic.domain.exception.AnalyticFailure(
                        "ANALYTIC_ACCESS_DENIED",
                        com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind.FORBIDDEN,
                        "Operation is not permitted",
                    )
                }
            },
            ProcessStaffDirectory { _, _ -> staff },
            StaffWorkSource { _, _, _ -> work },
            StaffShiftSource { _, _, _ -> shifts },
            AnalyticBoundary(),
            clock,
        )

    private fun ago(minutes: Long) = now.minusSeconds(minutes * 60)

    private fun interval(
        staffId: String,
        task: String,
        startedMinutesAgo: Long,
        endedMinutesAgo: Long?,
        pauses: List<StaffWorkPause> = emptyList(),
    ) = StaffWorkInterval(
        staffId,
        task,
        "case-$task",
        "Process_GuestServiceRequest",
        "Task_PerformService",
        ago(startedMinutesAgo),
        endedMinutesAgo?.let(::ago),
        pauses,
    )

    private fun shift(
        staffId: String,
        startedMinutesAgo: Long,
        endsMinutesAgo: Long,
    ) = StaffShift(staffId, ago(startedMinutesAgo), ago(endsMinutesAgo))

    @Test fun `capacity is the share of the shift time with work in hand, overlapping work counted once`() {
        shifts += shift("busy", 180, -60)
        work += interval("busy", "t1", 180, 120)
        work += interval("busy", "t2", 150, 90)
        work += interval("busy", "t3", 30, null)

        val result = service().read("hotel", 1, null, null)
        val busy = result.items.first { it.id == "busy" }

        assertEquals(1, busy.openCount)
        assertEquals(2, busy.completedCount)
        assertEquals(3600.0, busy.meanSeconds)
        assertEquals(listOf("t3"), busy.openWork.map { it.taskId })
        assertEquals(listOf("t2", "t1"), busy.recentWork.map { it.taskId })
        // 90 minutes of t1 and t2 together and 30 of t3, over the 180 minutes on shift so far
        assertEquals(67, busy.averageLoadPercent)
        // the last hour is the half hour of t3
        assertEquals(50, busy.currentLoadPercent)
        assertEquals(100, busy.peakLoadPercent)
        assertEquals(12, busy.series.size)
        assertEquals(ago(180), busy.series.first().at)
    }

    @Test fun `work outside a shift does not count and a bucket without shift time has no reading`() {
        shifts += shift("gone", 480, 360)
        work += interval("gone", "in", 540, 420)
        work += interval("gone", "after", 120, 60)

        val gone = service().read("hotel", 1, null, null).items.first { it.id == "gone" }

        // one of the two shift hours was worked; the work after the shift is left out
        assertEquals(50, gone.averageLoadPercent)
        assertEquals(2, gone.completedCount)
        assertEquals(8, gone.series.size)
        assertTrue(gone.series.all { it.at >= ago(480) && it.at < ago(360) })
        assertEquals(0, gone.currentLoadPercent)
    }

    @Test fun `a paused task holds nobody's time until it resumes`() {
        shifts += shift("quiet", 60, -60)
        work += interval("quiet", "t9", 60, null, listOf(StaffWorkPause(ago(45), ago(15))))

        val quiet = service().read("hotel", 1, null, null).items.first { it.id == "quiet" }

        assertEquals(50, quiet.averageLoadPercent)
        assertEquals(1, quiet.openCount)
    }

    @Test fun `a task still paused stops counting from its suspension`() {
        shifts += shift("quiet", 60, -60)
        work += interval("quiet", "t9", 60, null, listOf(StaffWorkPause(ago(30), null)))

        assertEquals(
            50,
            service()
                .read("hotel", 1, null, null)
                .items
                .first { it.id == "quiet" }
                .averageLoadPercent,
        )
    }

    @Test fun `work without any shift has no capacity instead of a guess`() {
        work += interval("never", "t7", 120, 60)

        val never = service().read("hotel", 1, null, null).items.first { it.id == "never" }

        assertNull(never.averageLoadPercent)
        assertNull(never.peakLoadPercent)
        assertTrue(never.series.isEmpty())
        assertEquals(0, never.currentLoadPercent)
        assertEquals(1, never.completedCount)
    }

    @Test fun `everyone on the roster is listed, on duty or not`() {
        assertEquals(
            setOf("busy", "quiet", "gone", "never"),
            service()
                .read("hotel", 1, null, null)
                .items
                .map { it.id }
                .toSet(),
        )
    }

    @Test fun `a person on shift with no work has no pace but a real zero capacity`() {
        shifts += shift("quiet", 60, -60)

        val quiet = service().read("hotel", 1, null, null).items.first { it.id == "quiet" }

        assertNull(quiet.meanSeconds)
        assertEquals(0, quiet.currentLoadPercent)
        assertEquals(0, quiet.averageLoadPercent)
    }

    @Test fun `open work older than a shift is not counted as live`() {
        work += interval("busy", "stale", 60 * 20, null)

        assertEquals(
            0,
            service()
                .read("hotel", 1, null, null)
                .items
                .first { it.id == "busy" }
                .openCount,
        )
    }

    @Test fun `authorizes first and rejects windows other than 1, 7 and 30 days`() {
        allowed = false
        assertEquals(
            AnalyticOperationFailureKind.FORBIDDEN,
            assertThrows(AnalyticOperationException::class.java) { service().read("hotel", 1, null, null) }.kind,
        )
        allowed = true
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            assertThrows(AnalyticOperationException::class.java) { service().read("hotel", 14, null, null) }.kind,
        )
    }
}
