package com.diid.stayflow.reporting

import com.diid.stayflow.booking.application.port.outbound.ReservationReportingRecord
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.service.OccupancyCalculator
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.InHouseBookingFact
import com.diid.stayflow.reporting.domain.model.NightAuditFigures
import com.diid.stayflow.reporting.domain.model.NightAuditKind
import com.diid.stayflow.reporting.domain.model.PostedChargeFact
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomBookingFact
import com.diid.stayflow.reporting.domain.model.RoomChargeFact
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.StayHistoryCoverage
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import com.diid.stayflow.reporting.domain.service.NightAuditInput
import com.diid.stayflow.reporting.domain.service.NightAuditor
import com.diid.stayflow.reporting.domain.service.ReportBuilders
import com.diid.stayflow.reporting.domain.service.RevenueRecognition
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class ReservationReportingDomainTest {
    private val date = LocalDate.parse("2026-10-21")
    private val range = ReportRange(date, date.plusDays(1))
    private val now = Instant.parse("2026-10-21T08:00:00Z")
    private val hotel = BookingAccommodation("hotel", ZoneId.of("Asia/Ho_Chi_Minh"), true)

    private fun native(
        id: String = "stay",
        guest: String? = "guest",
    ) = RevenueAccountFact("reservation:$id", "IN_HOUSE", "WALKIN", guest, 2, bookingId = null, reservationId = id)

    private fun nights(
        key: String,
        first: Long = 101,
        second: Long = 100,
    ) = listOf(
        StayRevenueFact(key, "standard", date, first),
        StayRevenueFact(key, "standard", date.plusDays(1), second),
    )

    private fun row(
        id: String = "stay",
        type: String = "standard",
        room: String = "101",
        plan: RatePlan = RatePlan.DAY,
        dates: List<PricedDate> = listOf(PricedDate(date, 101), PricedDate(date.plusDays(1), 100)),
    ) = ReservationReportingRecord(
        id,
        "RS000001",
        room,
        type,
        plan,
        BookingRoomStatus.IN_HOUSE,
        now.minusSeconds(3600),
        now.plusSeconds(2 * 86400),
        null,
        dates.sumOf { it.amount },
        dates,
    )

    @Test fun `revenue account provenance cannot silently claim both a booking and native reservation`() {
        assertThrows(IllegalArgumentException::class.java) {
            RevenueAccountFact("ambiguous", "IN_HOUSE", "WALKIN", null, 1, "booking", "stay")
        }
        assertThrows(IllegalArgumentException::class.java) {
            RevenueAccountFact("missing", "IN_HOUSE", "WALKIN", null, 1, null, null)
        }
    }

    @Test fun `bookingless admission earns room revenue and captured VAT while still in house`() {
        val account = native()
        val days =
            RevenueRecognition.days(
                range,
                nights(account.id),
                emptyList(),
                listOf(RoomChargeFact(account.id, 201, 20, 0, 0)),
                mapOf(account.id to account),
            )
        assertNull(account.bookingId)
        assertEquals("stay", account.reservationId)
        assertEquals(201L, days.sumOf { it.revenue })
        assertEquals(20L, days.sumOf { it.vat })
        assertEquals(listOf(10L, 10L), days.map { it.vat })
    }

    @Test fun `shared folio settlement does not collapse distinct native sales sources or duplicate ledger revenue`() {
        val native = native()
        val booked = RevenueAccountFact("booking", "CHECKED_IN", "AGODA", "booker", 2)
        val accounts = listOf(native, booked).associateBy { it.id }
        val stays = nights(native.id) + nights(booked.id, 300, 300)
        val lines =
            listOf(
                PostedChargeFact(native.id, date, "SERVICE", 40, 4),
                PostedChargeFact(booked.id, date, "SERVICE", 10, 1),
            )
        val rooms = listOf(RoomChargeFact(native.id, 201, 20, 0, 0), RoomChargeFact(booked.id, 600, 60, -100, -10))
        val days = RevenueRecognition.days(range, stays, lines, rooms, accounts)
        val bySource = ReportBuilders.bySource(range, RevenueRecognition.bookings(range, stays, lines, rooms, accounts))
        assertEquals(751L, days.sumOf { it.revenue })
        assertEquals(days.sumOf { it.revenue }, bySource.totals["revenue"])
        assertEquals(mapOf("WALKIN" to 241L, "AGODA" to 510L), bySource.rows.associate { it["source"] to it["revenue"] })
        assertEquals(75L, days.sumOf { it.vat })
    }

    @Test fun `native per-night discount and VAT shares conserve rounding over partial report ranges`() {
        val account = native()
        val facts = mapOf(account.id to account)
        val rooms = listOf(RoomChargeFact(account.id, 201, 20, -31, -3))
        val whole = RevenueRecognition.days(range, nights(account.id), emptyList(), rooms, facts)
        val slices =
            range.dates.flatMap { day ->
                RevenueRecognition.days(ReportRange(day, day), nights(account.id), emptyList(), rooms, facts)
            }
        assertEquals(whole, slices)
        assertEquals(170L, whole.sumOf { it.revenue })
        assertEquals(17L, whole.sumOf { it.vat })
    }

    @Test fun `native service cancellation reverses its posting day without rewriting the earlier day`() {
        val account = native()
        val lines =
            listOf(
                PostedChargeFact(account.id, date, "SERVICE", 100, 8),
                PostedChargeFact(account.id, date.plusDays(1), "SERVICE", -100, -8),
            )
        val days = RevenueRecognition.days(range, emptyList(), lines, emptyList(), mapOf(account.id to account))
        assertEquals(listOf(100L, -100L), days.map { it.service })
        assertEquals(listOf(8L, -8L), days.map { it.vat })
        assertEquals(0L, days.sumOf { it.revenue })
    }

    @Test fun `missing legacy primary guest does not discard native revenue from guest report totals`() {
        val account = native(guest = null)
        val revenues = RevenueRecognition.bookings(range, nights(account.id), emptyList(), emptyList(), mapOf(account.id to account))
        val report = ReportBuilders.guests(range, revenues, emptyList<GuestFact>())
        assertEquals(201L, report.totals["revenue"])
        assertEquals(1L, report.totals["stays"])
    }

    @Test fun `a moved native stay preserves revenue and room type of nights already consumed`() {
        val reservation =
            row(
                type = "suite",
                room = "202",
                dates =
                    listOf(PricedDate(date, 101, "101", "standard"), PricedDate(date.plusDays(1), 200, "202", "suite")),
            )
        val parts = reservation.byRoomType()
        assertEquals(setOf("standard", "suite"), parts.keys)
        assertEquals(
            "101",
            parts
                .getValue("standard")
                .pricedDates
                .single()
                .roomId,
        )
        assertEquals(301L, parts.values.sumOf { it.roomTotal })
        assertEquals(
            listOf(101L, 200L),
            OccupancyCalculator
                .days(listOf(reservation.occupancy()), date, date.plusDays(1), hotel)
                .map { it.roomRevenueSold },
        )
    }

    @Test fun `room resold between booked and native guests on same date counts one sold physical room`() {
        val first = row("first", dates = listOf(PricedDate(date, 100)))
        val second = row("second", dates = listOf(PricedDate(date, 120)))
        val days = OccupancyCalculator.days(listOf(first.occupancy(), second.occupancy()), date, date, hotel)
        assertEquals(1, days.single().roomNightsSold)
        assertEquals(220L, days.single().roomRevenueSold)
    }

    @Test fun `hour native stays are day use and never inflate sold overnight capacity`() {
        val reservation = row(plan = RatePlan.HOUR, dates = listOf(PricedDate(date, 90)))
        val day = OccupancyCalculator.days(listOf(reservation.occupancy()), date, date, hotel).single()
        assertEquals(0, day.roomNightsSold)
        assertEquals(1, day.dayUseSold)
        assertEquals(90L, day.dayUseRevenue)
    }

    @Test fun `night audit exposes uncertain pre-migration room history without inventing completeness`() {
        val knownFrom = now.plusSeconds(86400)
        val input =
            NightAuditInput(
                date,
                now,
                now,
                emptyList(),
                emptyList(),
                emptySet(),
                emptyList(),
                null,
                emptyList(),
                NightAuditFigures(0, 0, null, 0, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
                stayHistoryCoverage = StayHistoryCoverage(false, knownFrom),
            )
        val audit = NightAuditor.audit(input)
        assertEquals(false, audit.stayHistoryComplete)
        assertEquals(knownFrom, audit.stayHistoryKnownFrom)
    }

    @Test fun `night audit identifies overdue bookingless reservation without a fabricated booking link`() {
        val due = now.minusSeconds(1)
        val input =
            NightAuditInput(
                date,
                now,
                now,
                listOf(RoomFact("101", "101", true, "READY")),
                listOf(RoomBookingFact("101", setOf("OVERDUE"), listOf(InHouseBookingFact(null, "RS000001", true, due, "stay")))),
                setOf("101"),
                emptyList(),
                null,
                emptyList(),
                NightAuditFigures(0, 1, null, 0, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
            )
        val items = NightAuditor.audit(input).items
        assertTrue(items.any { it.kind == NightAuditKind.AVAILABLE_WITH_GUEST })
        val overdue = items.single { it.kind == NightAuditKind.OVERDUE_CHECKOUT }
        assertNull(overdue.bookingId)
        assertNull(overdue.bookingCode)
        assertEquals("stay", overdue.reservationId)
        assertEquals("RS000001", overdue.reservationCode)
    }
}
