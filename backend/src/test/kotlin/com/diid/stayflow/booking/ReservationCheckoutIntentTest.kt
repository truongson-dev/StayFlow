package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.model.StayPrice
import com.diid.stayflow.booking.domain.service.ReservationCheckoutGeneration
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate

class ReservationCheckoutIntentTest {
    private val now = Instant.parse("2026-10-21T04:00:00Z")
    private val price = StayPrice(RatePlan.DAY, 1000000, 1200000, listOf(PricedDate(LocalDate.parse("2026-10-21"), 1200000)))

    private fun intent(required: Boolean = true) = ReservationCheckoutIntent("hotel", "stay", now, CheckoutTrigger.GUEST, required, price)

    @Test fun `fee review requires completed inspection reason and current version`() {
        assertThrows(BookingFailure::class.java) { intent().reviewed("Không thu", 0, now) }
        val inspected = intent().inspected("task", now)
        assertThrows(BookingFailure::class.java) { inspected.reviewed("  ", 0, now) }
        assertThrows(BookingFailure::class.java) { inspected.reviewed("Không thu", null, now) }
        val reviewed = inspected.reviewed("  Không thu phí  ", 0, now)
        assertEquals("Không thu phí", reviewed.reviewNote)
        assertEquals(1L, reviewed.reviewVersion)
        assertEquals(now, reviewed.reviewedAt)
        assertThrows(BookingFailure::class.java) { reviewed.reviewed("Ghi phí", 0, now) }
        assertEquals(2L, reviewed.reviewed("Ghi phí", 1, now).reviewVersion)
        assertThrows(BookingFailure::class.java) { reviewed.cancel(now).reviewed("Ghi phí", 1, now) }
    }

    @Test fun `same-clock restart has a distinct persisted microsecond generation`() {
        val first = ReservationCheckoutGeneration.next(null, now.plusNanos(999))
        val next = ReservationCheckoutGeneration.next(first, now.plusNanos(999))
        assertEquals(now, first)
        assertEquals(now.plusNanos(1000), next)
        assertNotEquals(first, next)
    }

    @Test fun `later wall time starts at its own database timestamp precision`() {
        assertEquals(now.plusSeconds(10), ReservationCheckoutGeneration.next(now, now.plusSeconds(10).plusNanos(123)))
    }

    @Test fun `required inspection and recorded charges must precede final departure`() {
        assertThrows(BookingFailure::class.java) { intent().finish(now) }
        assertThrows(BookingFailure::class.java) { intent().inspected("task", now).finish(now) }
        val finished = intent().inspected("task", now).priced(now).finish(now.plusSeconds(1))
        assertFalse(finished.active)
        assertEquals(finished.finalizedAt, finished.keyReturnedAt)
    }

    @Test fun `waived inspection still requires explicit pricing before key return`() {
        assertThrows(BookingFailure::class.java) { intent(false).finish(now) }
        assertNotNull(intent(false).priced(now).finish(now).finalizedAt)
    }

    @Test fun `retries preserve the first recorded milestone and finalized departure`() {
        val priced = intent(false).priced(now)
        assertEquals(now, priced.priced(now.plusSeconds(5)).chargesRecordedAt)
        val done = priced.finish(now.plusSeconds(1))
        assertEquals(done, done.finish(now.plusSeconds(10)))
    }

    @Test fun `cancelled departure retains its original captured quote for exact restoration`() {
        val cancelled = intent().priced(now).cancel(now.plusSeconds(2))
        assertEquals(price, cancelled.originalPrice)
        assertFalse(cancelled.active)
        assertNull(cancelled.finalizedAt)
        assertEquals(cancelled, cancelled.cancel(now.plusSeconds(10)))
    }

    @Test fun `cancelled attempt cannot receive stale inspection pricing or departure callbacks`() {
        val cancelled = intent().cancel(now)
        assertThrows(BookingFailure::class.java) { cancelled.inspected("late-task", now) }
        assertThrows(BookingFailure::class.java) { cancelled.priced(now) }
        assertThrows(BookingFailure::class.java) { cancelled.finish(now) }
    }

    @Test fun `finalized attempt cannot be cancelled or repriced`() {
        val done = intent(false).priced(now).finish(now)
        assertThrows(BookingFailure::class.java) { done.cancel(now) }
        assertThrows(BookingFailure::class.java) { done.priced(now) }
    }

    @Test fun `completed inspection timestamp is not erased by a repeated pending observation`() {
        val inspected = intent().inspected("task", now)
        assertEquals(now, inspected.inspected("task", null).inspectionCompletedAt)
        assertEquals(price, inspected.originalPrice)
    }
}
