package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.inbound.web.request.GuestRequestReader
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestRetention
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestRoomAvailability
import com.diid.stayflow.guest.application.port.outbound.GuestRoomType
import com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.service.GuestAccess
import com.diid.stayflow.guest.application.service.GuestBoundary
import com.diid.stayflow.guest.application.service.ReadCheckinOptionsService
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset

class ReadCheckinOptionsTest {
    private val arrival = LocalDate.parse("2026-10-13")
    private val departure = arrival.plusDays(1)
    private val today = LocalDate.parse("2026-10-12")
    private val hotel = GuestAccommodation("hotel-a", true, ZoneId.of("Asia/Ho_Chi_Minh"), "Hotel A", native = true)
    private val availability = mock(GuestRoomAvailability::class.java)
    private val types = mock(GuestRoomTypes::class.java)
    private val retention = mock(GuestRetentionPolicies::class.java)
    private val work =
        object : GuestUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun <T> executeNew(block: () -> T): T = block()
        }

    @Test fun `dated options expose counts for the actual hotel types and ignore foreign types`() {
        `when`(availability.counts("hotel-a", arrival, departure)).thenReturn(mapOf("type-1" to 4, "foreign-type" to 99))
        val result = service().execute("hotel-a", arrival, departure)

        assertEquals("Hotel A", result.accommodationName)
        assertEquals(listOf("type-1", "empty-type"), result.roomTypes.map { it.id })
        assertEquals(listOf(4, 0), result.roomTypes.map { it.availableCount })
        verify(availability).counts("hotel-a", arrival, departure)
    }

    @Test fun `only a hotel run on StayFlow asks a group how it pays`() {
        assertEquals(true, service().execute("hotel-a", null, null).asksGroupPayment)
        assertEquals(false, service(hotel.copy(native = false)).execute("hotel-a", null, null).asksGroupPayment)
    }

    @Test fun `undated options retain the existing catalog and unknown counts without reading inventory`() {
        val result = service().execute("hotel-a", null, null)

        assertEquals(today, result.today)
        assertEquals(today.plusDays(7), result.maxCheckInDate)
        result.roomTypes.forEach { assertNull(it.availableCount) }
        verifyNoInteractions(availability)
    }

    @Test fun `external inventory remains unknown`() {
        `when`(availability.counts("hotel-a", arrival, departure)).thenReturn(null)

        service().execute("hotel-a", arrival, departure).roomTypes.forEach { assertNull(it.availableCount) }
    }

    @Test fun `partial ranges past dates reversed ranges and arrivals beyond retention are rejected before inventory`() {
        val service = service()
        val cases =
            listOf(
                Triple(arrival, null, "checkOutDate"),
                Triple(null, departure, "checkInDate"),
                Triple(today.minusDays(1), departure, "checkInDate"),
                Triple(arrival, arrival, "checkOutDate"),
                Triple(today.plusDays(8), today.plusDays(9), "checkInDate"),
            )
        for ((checkIn, checkOut, field) in cases) {
            val failure = assertThrows<GuestOperationException> { service.execute("hotel-a", checkIn, checkOut) }
            assertEquals("GUEST_INVALID_INPUT", failure.code)
            assertEquals(field, failure.params["field"])
        }
        verifyNoInteractions(availability)
    }

    @Test fun `closed or missing hotels are indistinguishable and expose no inventory or catalog`() {
        for (property in listOf(hotel.copy(open = false), null)) {
            val failure = assertThrows<GuestOperationException> { service(property).execute("hotel-a", arrival, departure) }
            assertEquals("GUEST_NOT_FOUND", failure.code)
        }
        verifyNoInteractions(types, availability, retention)
    }

    @Test fun `unknown hotel scope is rejected even when dates are invalid`() {
        val failure = assertThrows<GuestOperationException> { service().execute("foreign", arrival, null) }

        assertEquals("GUEST_NOT_FOUND", failure.code)
        verifyNoInteractions(availability)
    }

    @Test fun `query dates are strict ISO dates and name the malformed field`() {
        val reader = GuestRequestReader()
        assertNull(reader.optionalDate(null, "checkInDate"))
        assertEquals(arrival, reader.optionalDate("2026-10-13", "checkInDate"))
        val failure = assertThrows<GuestOperationException> { reader.optionalDate("2026-02-30", "checkOutDate") }
        assertEquals("GUEST_INVALID_INPUT", failure.code)
        assertEquals("checkOutDate", failure.params["field"])
    }

    private fun service(property: GuestAccommodation? = hotel): ReadCheckinOptionsService {
        `when`(types.list("hotel-a")).thenReturn(
            listOf(
                GuestRoomType("type-1", "Standard", 2, 1),
                GuestRoomType("empty-type", "Suite", 3, 2),
            ),
        )
        `when`(retention.retention("hotel-a")).thenReturn(GuestRetention(24, 7))
        val access =
            GuestAccess(
                mock(GuestCurrentActor::class.java),
                mock(GuestAuthorization::class.java),
                GuestAccommodations {
                    property?.takeIf { hotel -> hotel.id == it }
                },
                com.diid.stayflow.guest.application.port.outbound
                    .GuestSubscription { },
            )
        return ReadCheckinOptionsService(
            work,
            access,
            types,
            retention,
            Clock.fixed(Instant.parse("2026-10-12T03:00:00Z"), ZoneOffset.UTC),
            GuestBoundary(),
            availability,
            CheckinGroupRules(),
        )
    }
}
