package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.CheckoutSettlements
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationSettlement
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.ManagedCheckoutStages
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutStage
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.ZoneOffset

class ManagedCheckoutStagesTest {
    private val now = Instant.parse("2026-10-30T05:00:00Z")
    private val scope = BookingScope(BookingAccommodation("hotel", ZoneOffset.UTC, native = true), null, now)
    private val bookings = mock(BookingRepository::class.java)
    private val intents = InMemoryCheckoutIntents()
    private val inspections = mock(BookingInspections::class.java)
    private val billing = mock(ReservationBilling::class.java)
    private val stages = ManagedCheckoutStages(bookings, intents, inspections, billing)
    private val first = stay("first")
    private val second = stay("second")

    private fun stay(id: String) =
        ManagedReservation(
            id,
            "hotel",
            "booking",
            "room-$id",
            "type",
            RatePlan.DAY,
            BookingRoomStatus.IN_HOUSE,
            now.minusSeconds(86400),
            null,
            100,
            100,
            emptyList(),
            code = "TEST1234",
            expiresAt = now.minusSeconds(1),
        )

    private fun intent(
        id: String,
        inspection: Boolean = true,
        charged: Boolean = false,
    ) = ReservationCheckoutIntent(
        "hotel",
        id,
        now,
        CheckoutTrigger.GUEST,
        inspection,
        first.price,
        inspectionTaskId = if (inspection) "inspection-$id" else null,
        chargesRecordedAt = now.takeIf { charged },
    )

    private fun balance(
        balance: Long,
        mustSettle: Boolean,
    ) {
        `when`(billing.checkoutSettlements("hotel", setOf("first"), setOf("booking"))).thenReturn(
            CheckoutSettlements(mapOf("first" to ReservationSettlement("folio", balance, mustSettle, null)), emptyMap()),
        )
    }

    @Test fun `overdue is independent from checkout and a guest request waits for its inspection`() {
        balance(100, true)
        assertNull(stages.read(scope, listOf(first))[first.id])
        intents.save(intent(first.id))
        assertEquals(CheckoutStage.AWAITING_INSPECTION, stages.read(scope, listOf(first))[first.id])
        `when`(inspections.outcomes("hotel", listOf("inspection-first"))).thenReturn(
            listOf(InspectionOutcome("inspection-first", InspectionStatus.COMPLETED, now)),
        )
        assertEquals(CheckoutStage.IN_PROGRESS, stages.read(scope, listOf(first))[first.id])
        intents.save(intent(first.id).cancel(now))
        assertNull(stages.read(scope, listOf(first))[first.id])
    }

    @Test fun `positive due alone waits for payment after charges while refund zero and shared nonfinal departure do not`() {
        intents.save(intent(first.id, inspection = false, charged = true))
        for ((amount, mustSettle, expected) in listOf(
            Triple(100L, true, CheckoutStage.AWAITING_PAYMENT),
            Triple(0L, true, CheckoutStage.IN_PROGRESS),
            Triple(-100L, true, CheckoutStage.IN_PROGRESS),
            Triple(100L, false, CheckoutStage.IN_PROGRESS),
        )) {
            balance(amount, mustSettle)
            assertEquals(expected, stages.read(scope, listOf(first))[first.id])
        }
    }

    @Test fun `external PMS never reads financial facts even for charged checkout`() {
        intents.save(intent(first.id, inspection = false, charged = true))
        val external = BookingScope(BookingAccommodation("hotel", ZoneOffset.UTC, native = false), null, now)
        assertEquals(CheckoutStage.IN_PROGRESS, stages.read(external, listOf(first))[first.id])
        verifyNoInteractions(billing)
    }

    @Test fun `a page batches workflows settlements and task outcomes instead of reading each stay`() {
        val rows = (1..200).map { stay("stay-$it") }
        rows.forEach { intents.save(intent(it.id)) }
        stages.read(scope, rows)
        val ids = rows.map { it.id }.toSet()
        verify(bookings).rooms("hotel", setOf("booking"))
        verify(bookings).checkouts("hotel", setOf("booking"))
        verify(billing).checkoutSettlements("hotel", ids, setOf("booking"))
        rows.map { "inspection-${it.id}" }.chunked(100).forEach { verify(inspections).outcomes("hotel", it) }
    }

    @Test fun `ROOM covers only its stay and a finalized stay has no stage`() {
        intents.save(intent(first.id, inspection = false))
        `when`(
            billing.checkoutSettlements("hotel", setOf("first", "second"), setOf("booking")),
        ).thenReturn(CheckoutSettlements(emptyMap(), emptyMap()))
        val result = stages.read(scope, listOf(first, second))
        assertEquals(CheckoutStage.IN_PROGRESS, result[first.id])
        assertNull(result[second.id])
        assertNull(stages.read(scope, listOf(first.copy(status = BookingRoomStatus.CHECKED_OUT)))[first.id])
    }

    @Test fun `BOOKING covers every room still in house and uses current inspection results without persisting milestones`() {
        val workflow =
            BookingCheckout(
                "checkout",
                "hotel",
                "booking",
                CheckoutTrigger.GUEST,
                true,
                listOf("a", "b"),
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                now,
                null,
                now,
                now,
            )
        `when`(bookings.checkouts("hotel", setOf("booking"))).thenReturn(listOf(workflow))
        `when`(billing.checkoutSettlements("hotel", setOf("first", "second"), setOf("booking"))).thenReturn(
            CheckoutSettlements(
                emptyMap(),
                mapOf("booking" to 100L),
            ),
        )
        assertEquals(setOf(CheckoutStage.AWAITING_INSPECTION), stages.read(scope, listOf(first, second)).values.toSet())
        `when`(inspections.outcomes("hotel", listOf("a", "b"))).thenReturn(
            listOf("a", "b").map {
                InspectionOutcome(it, InspectionStatus.COMPLETED, now)
            },
        )
        assertEquals(setOf(CheckoutStage.IN_PROGRESS), stages.read(scope, listOf(first, second)).values.toSet())
        `when`(bookings.checkouts("hotel", setOf("booking"))).thenReturn(listOf(workflow.copy(chargesRecordedAt = now)))
        assertEquals(setOf(CheckoutStage.AWAITING_PAYMENT), stages.read(scope, listOf(first, second)).values.toSet())
        `when`(billing.checkoutSettlements("hotel", setOf("first", "second"), setOf("booking"))).thenReturn(
            CheckoutSettlements(
                emptyMap(),
                mapOf("booking" to 0L),
            ),
        )
        assertEquals(setOf(CheckoutStage.IN_PROGRESS), stages.read(scope, listOf(first, second)).values.toSet())
    }
}
