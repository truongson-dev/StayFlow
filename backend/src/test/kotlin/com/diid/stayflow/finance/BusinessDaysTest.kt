package com.diid.stayflow.finance

import com.diid.stayflow.finance.application.port.outbound.BusinessDayIssue
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinancePolicies
import com.diid.stayflow.finance.application.result.FinanceOperationException
import com.diid.stayflow.finance.application.service.BusinessDayBlockers
import com.diid.stayflow.finance.application.service.BusinessDays
import com.diid.stayflow.finance.application.service.FinanceScope
import com.diid.stayflow.finance.domain.exception.FinanceFailure
import com.diid.stayflow.finance.domain.model.BusinessDay
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.CashShiftSettings
import com.diid.stayflow.finance.domain.model.FinanceAccommodation
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository
import com.diid.stayflow.finance.domain.service.BusinessDayClosingPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset

class BusinessDaysTest {
    private val rows = mutableListOf<BusinessDay>()
    private var guarded = false
    private var atLock: Instant? = null
    private var now = Instant.parse("2026-10-10T22:00:00Z")
    private val clock =
        object : Clock() {
            override fun instant() = now

            override fun getZone(): ZoneId = ZoneOffset.UTC

            override fun withZone(zone: ZoneId): Clock = this
        }
    private val repository =
        object : BusinessDayRepository {
            override fun closedBefore(
                accommodationId: String,
                before: LocalDate?,
                limit: Int,
            ) = rows
                .filter { it.accommodationId == accommodationId && it.closedAt != null && (before == null || it.date < before) }
                .sortedByDescending { it.date }
                .take(limit)

            override fun current(accommodationId: String) =
                rows.singleOrNull { it.accommodationId == accommodationId && it.closedAt == null }

            override fun find(
                accommodationId: String,
                date: LocalDate,
            ) = rows.singleOrNull {
                it.accommodationId == accommodationId &&
                    it.date == date
            }

            override fun insert(day: BusinessDay) {
                check(guarded)
                check(rows.none { it.accommodationId == day.accommodationId && (it.date == day.date || it.closedAt == null) })
                rows += day
            }

            override fun close(day: BusinessDay) {
                check(guarded)
                val index = rows.indexOfFirst { it.id == day.id && it.closedAt == null }
                check(index >= 0)
                rows[index] = day
            }
        }
    private val service =
        BusinessDays(
            repository,
            FinanceLocks { _, key ->
                check(key == BusinessDays.LOCK)
                guarded = true
                atLock?.let { now = it }
            },
            FinancePolicies { CashShiftSettings(CashShiftMode.OFF, LocalTime.of(6, 0)) },
            BusinessDayClosingPolicy(),
            clock,
        )

    private fun scope(
        at: String,
        hotel: String = "hotel",
    ): FinanceScope {
        now = Instant.parse(at)
        return FinanceScope(
            FinanceAccommodation(hotel, ZoneId.of("Asia/Ho_Chi_Minh"), true),
            FinanceActorRef("OWNER", "owner"),
            now,
        )
    }

    private val clear = BusinessDayBlockers(false, false, false, false)

    @Test fun `night postings use configured business date and keep it until explicit close`() {
        val first = service.current(scope("2026-10-10T22:00:00Z")) // 05:00 next morning, before close.
        assertEquals(LocalDate.of(2026, 10, 10), first.date)
        assertEquals(first, service.current(scope("2026-10-11T10:00:00Z")))
    }

    @Test fun `close replay retains author time and note without closing next date or rereading mutable blockers`() {
        val first = service.current(scope("2026-10-10T22:00:00Z"))
        val closed = service.close(scope("2026-10-11T00:00:00Z"), first.date, "Reconciled") { clear }
        val replay =
            service.close(
                scope("2026-10-12T00:00:00Z"),
                first.date,
                "Reconciled",
            ) { error("Replay must not read today's checklist") }
        assertEquals(closed, replay)
        assertEquals(2, rows.size)
        assertEquals(first.date.plusDays(1), service.current(scope("2026-10-12T00:00:00Z")).date)
    }

    @Test fun `blocked close preserves current day and creates no next day`() {
        val first = service.current(scope("2026-10-10T22:00:00Z"))
        assertThrows<FinanceFailure> {
            service.close(scope("2026-10-11T00:00:00Z"), first.date, null) { clear.copy(cashShift = true) }
        }
        assertEquals(listOf(first), rows)
        assertEquals(first, service.current(scope("2026-10-11T00:00:00Z")))
    }

    @Test fun `unknown checklist facts cannot silently authorize closing`() {
        assertThrows<FinanceOperationException> {
            BusinessDayBlockers.from(listOf(BusinessDayIssue("unknown", "reference", "Unexpected blocker")))
        }
    }

    @Test fun `hotel business dates initialize independently`() {
        val first = service.current(scope("2026-10-10T22:00:00Z"))
        val second = service.current(scope("2026-10-11T00:00:00Z", "another"))
        assertEquals(first.date.plusDays(1), second.date)
        assertEquals(first, repository.current("hotel"))
    }

    @Test fun `waiting across cash cutoff initializes using time after guard acquisition`() {
        atLock = Instant.parse("2026-10-10T23:01:00Z") // 06:01, after the hotel's cash cutoff.
        val first = service.current(scope("2026-10-10T22:59:00Z"))
        assertEquals(LocalDate.of(2026, 10, 11), first.date)
        assertEquals(atLock, first.openedAt)
    }

    @Test fun `close time is taken after waiting and checking blockers`() {
        val first = service.current(scope("2026-10-10T22:00:00Z"))
        val beforeCutoff = scope("2026-10-10T22:59:00Z")
        atLock = Instant.parse("2026-10-10T23:01:00Z")
        val afterChecks = Instant.parse("2026-10-10T23:02:00Z")
        val closed =
            service.close(beforeCutoff, first.date, null) {
                now = afterChecks
                clear
            }
        assertEquals(afterChecks, closed.closedAt)
        assertEquals(afterChecks, repository.current("hotel")?.openedAt)
    }
}
