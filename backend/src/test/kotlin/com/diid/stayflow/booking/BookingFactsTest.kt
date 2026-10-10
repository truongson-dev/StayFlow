package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.command.BookingActor
import com.diid.stayflow.booking.application.port.outbound.BookingAuthorization
import com.diid.stayflow.booking.application.port.outbound.BookingFactRecord
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.query.BookingFactsQuery
import com.diid.stayflow.booking.application.result.BookingOperationException
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.ReadBookingFactsService
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class BookingFactsTest {
    private val reads = mutableListOf<Pair<String, Collection<String>>>()
    private val work =
        object : BookingUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }

    // System reads carry no actor: identity and authorization must never be asked.
    private val access =
        BookingAccess(
            { error("system reads have no actor") },
            object : BookingAuthorization {
                override fun require(
                    actor: BookingActor,
                    accommodationId: String,
                    permission: String,
                ) = error("system reads are not authorized per actor")

                override fun allows(
                    actor: BookingActor,
                    accommodationId: String,
                    permission: String,
                ): Boolean = error("system reads are not authorized per actor")
            },
            { BookingAccommodation(it, ZoneId.of("Asia/Ho_Chi_Minh"), native = false) },
            Clock.fixed(Instant.parse("2026-09-25T03:00:00Z"), ZoneOffset.UTC),
            { error("system fact reads do not authorize guest operations") },
        )

    private val service =
        ReadBookingFactsService(work, access) { accommodationId, ids ->
            reads += accommodationId to ids
            listOf(
                // 2026-09-01 23:30 → 2026-09-03 11:00 in Hà Nội: two business nights, though only one UTC date apart.
                BookingFactRecord(
                    "b-1",
                    "BK26-0001",
                    "CHECKED_OUT",
                    "DIRECT",
                    "g-1",
                    Instant.parse("2026-09-01T16:30:00Z"),
                    Instant.parse("2026-09-03T04:00:00Z"),
                    Instant.parse("2026-08-20T02:00:00Z"),
                    pricedNights = 2,
                ),
                // 2026-09-02 08:00 → 20:00 the same date: a DAY stay still sells its one night.
                BookingFactRecord(
                    "b-2",
                    "BK26-0002",
                    "CHECKED_OUT",
                    "DIRECT",
                    "g-1",
                    Instant.parse("2026-09-02T01:00:00Z"),
                    Instant.parse("2026-09-02T13:00:00Z"),
                    Instant.parse("2026-08-20T02:00:00Z"),
                    pricedNights = 1,
                ),
                // An hourly stay has no night.
                BookingFactRecord(
                    "b-3",
                    "BK26-0003",
                    "CHECKED_OUT",
                    "WALKIN",
                    "g-1",
                    Instant.parse("2026-09-02T01:00:00Z"),
                    Instant.parse("2026-09-02T04:00:00Z"),
                    Instant.parse("2026-08-20T02:00:00Z"),
                ),
            )
        }

    @Test fun `booking facts count business nights in the accommodation zone`() {
        val facts = service.execute(BookingFactsQuery("hotel-a", setOf("b-1")))
        assertEquals(listOf(2, 1, 0), facts.map { it.nights })
        assertEquals("CHECKED_OUT", facts.first().status)
        assertEquals(listOf("hotel-a" to setOf("b-1")), reads)
    }

    @Test fun `booking facts read nothing for no ids and refuse more than one page`() {
        assertEquals(emptyList<Any>(), service.execute(BookingFactsQuery("hotel-a", emptySet())))
        assertTrue(reads.isEmpty())
        val failure =
            assertThrows(BookingOperationException::class.java) {
                service.execute(BookingFactsQuery("hotel-a", (1..501).map { "b-$it" }.toSet()))
            }
        assertEquals("BOOKING_INVALID_INPUT", failure.code)
        assertEquals(mapOf("field" to "bookingIds"), failure.params)
        assertTrue(reads.isEmpty())
    }
}
