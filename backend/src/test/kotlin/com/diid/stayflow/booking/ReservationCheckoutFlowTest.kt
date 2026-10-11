package com.diid.stayflow.booking

import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckInFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFactKind
import com.diid.stayflow.booking.application.port.outbound.CheckoutOpener
import com.diid.stayflow.booking.application.port.outbound.CheckoutProcessLink
import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationSettlement
import com.diid.stayflow.booking.application.service.BookingAccess
import com.diid.stayflow.booking.application.service.BookingScope
import com.diid.stayflow.booking.application.service.ManagedReservationDesk
import com.diid.stayflow.booking.application.service.ReservationCheckoutFlow
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.time.ZoneOffset

class ReservationCheckoutFlowTest {
    private val now = Instant.parse("2026-10-29T04:00:00Z")
    private val scope =
        BookingScope(BookingAccommodation("hotel", ZoneOffset.ofHours(7), native = true), BookingActorRef("STAFF", "clerk"), now)
    private val intents = InMemoryCheckoutIntents()
    private val inspections = RecordingInspections()
    private val process = RecordingProcess()

    private val row = stay("stay")
    private val billing = mock(ReservationBilling::class.java)

    private val flow =
        ReservationCheckoutFlow(
            object : BookingUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            },
            mock(BookingAccess::class.java),
            mock(ManagedReservationDesk::class.java),
            mock(ManagedReservationRepository::class.java),
            intents,
            inspections,
            billing,
            process,
            mock(ReadCheckoutChatUseCase::class.java),
            mock(BookingRepository::class.java),
            GuestCheckoutInspection { _, _ -> null },
        )

    @Test fun `the desk opens the booking's checkout through its last room in house and any other room alone`() {
        for ((mustSettle, opener) in listOf(true to CheckoutOpener.RECEPTION, false to CheckoutOpener.ROOM)) {
            val id = "stay-$opener"
            `when`(billing.settlement("hotel", id)).thenReturn(ReservationSettlement("folio", 0, mustSettle, id))
            process.facts.clear()

            flow.begin(scope, stay(id), CheckoutTrigger.RECEPTION)

            assertEquals(listOf(opener), process.facts.map { it.opener })
        }
    }

    @Test fun `a guest's request opens the checkout as the guest whatever the room's settlement`() {
        `when`(billing.settlement("hotel", "stay")).thenReturn(ReservationSettlement("folio", 0, true, "stay"))

        flow.begin(scope, row, CheckoutTrigger.GUEST)

        assertEquals(listOf(CheckoutOpener.GUEST), process.facts.map { it.opener })
    }

    @Test fun `a checkout starts undecided and dispatches no inspection`() {
        val (intent, created) = flow.begin(scope, row, CheckoutTrigger.GUEST)

        assertTrue(created)
        assertFalse(intent.inspectionDecided)
        assertNull(intent.inspectionTaskId)
        assertEquals(emptyList<String>(), inspections.created)
        assertEquals(listOf(CheckoutFactKind.OPENED), process.facts.map { it.kind })
        assertEquals(intent, intents.find("hotel", "stay"))
    }

    @Test fun `sending the room dispatches the inspection which reports into the checkout case the request opened`() {
        process.link = CheckoutProcessLink("stay", "case-1")
        val begun = flow.begin(scope, row, CheckoutTrigger.GUEST).first

        val sent = flow.requestInspection(scope, row, begun)

        assertEquals(listOf("stay"), inspections.created)
        assertEquals(listOf(process.link), inspections.links)
        assertEquals("task-1", sent.inspectionTaskId)
        assertTrue(sent.inspectionRequired)
        assertTrue(sent.inspectionPending)
        assertEquals(sent, intents.find("hotel", "stay"))
        assertEquals(listOf(CheckoutFactKind.OPENED, CheckoutFactKind.INSPECTION_REQUESTED), process.facts.map { it.kind })
    }

    @Test fun `a repeated request, the desk adopting it and a repeated send keep the one inspection`() {
        val first = flow.begin(scope, row, CheckoutTrigger.GUEST).first
        val sent = flow.requestInspection(scope, row, first)

        val repeated = flow.begin(scope, row, CheckoutTrigger.GUEST)
        val adopted = flow.begin(scope, row, CheckoutTrigger.RECEPTION)
        val again = flow.requestInspection(scope, row, adopted.first)

        assertFalse(repeated.second)
        assertFalse(adopted.second)
        assertEquals(sent.inspectionTaskId, repeated.first.inspectionTaskId)
        assertEquals(sent, again)
        assertEquals(listOf("stay"), inspections.created)
    }

    @Test fun `a guest request and the desk send the same inspection`() {
        `when`(billing.settlement("hotel", "stay")).thenReturn(ReservationSettlement("folio", 0, false, "stay"))
        flow.requestInspection(scope, row, flow.begin(scope, row, CheckoutTrigger.RECEPTION).first)
        val desk = inspections.contents.single()

        val other = stay("other")
        flow.requestInspection(scope, other, flow.begin(scope, other, CheckoutTrigger.GUEST).first)

        assertEquals(listOf(desk, desk), inspections.contents)
    }

    @Test fun `skipping dispatches none, records nothing for the desk and stays skipped`() {
        val begun = flow.begin(scope, row, CheckoutTrigger.GUEST).first

        val skipped = flow.skipInspection(scope, row, begun)

        assertTrue(skipped.inspectionDecided)
        assertFalse(skipped.inspectionRequired)
        assertFalse(skipped.inspectionPending)
        assertEquals(now, skipped.inspectionSkippedAt)
        assertEquals(emptyList<String>(), inspections.created)
        assertEquals(0, inspections.cancelled)
        assertEquals(skipped, intents.find("hotel", "stay"))
        // The first choice stands: neither a repeat nor a late send changes it or creates a task.
        assertEquals(skipped, flow.skipInspection(scope, row, skipped))
        assertEquals(skipped, flow.requestInspection(scope, row, skipped))
        assertEquals(emptyList<String>(), inspections.created)
    }

    @Test fun `skipping a sent inspection that is still open cancels its task`() {
        `when`(billing.settlement("hotel", "stay")).thenReturn(ReservationSettlement("folio", 0, false, "stay"))
        val sent = flow.requestInspection(scope, row, flow.begin(scope, row, CheckoutTrigger.RECEPTION).first)

        val skipped = flow.skipInspection(scope, row, sent)

        assertEquals(1, inspections.cancelled)
        assertFalse(skipped.inspectionRequired)
        assertFalse(skipped.inspectionPending)
        assertNull(skipped.inspectionTaskId)
        assertEquals(now, skipped.inspectionSkippedAt)
        assertEquals(
            listOf(CheckoutFactKind.OPENED, CheckoutFactKind.INSPECTION_REQUESTED, CheckoutFactKind.INSPECTION_SKIPPED),
            process.facts.map { it.kind },
        )
    }

    private fun stay(id: String) =
        ManagedReservation(
            id = id,
            accommodationId = "hotel",
            bookingId = null,
            roomId = "room",
            roomTypeId = "type",
            ratePlan = RatePlan.DAY,
            status = BookingRoomStatus.IN_HOUSE,
            checkedInAt = now,
            checkedOutAt = null,
            baseAmount = 0,
            roomTotal = 0,
            pricedDates = emptyList(),
            code = "1234",
            expiresAt = now.plusSeconds(86_400),
        )

    /** Not idempotent on purpose: a second call from the flow would show up as a second task. */
    private class RecordingInspections : BookingInspections {
        override fun forReservations(
            accommodationId: String,
            reservationIds: Set<String>,
        ): Map<String, InspectionOutcome> = emptyMap()

        val created = mutableListOf<String>()
        val contents = mutableListOf<String>()
        val links = mutableListOf<CheckoutProcessLink?>()

        override fun create(
            accommodationId: String,
            roomId: String,
            reservationId: String,
            content: String,
            process: CheckoutProcessLink?,
        ): String {
            created += reservationId
            contents += content
            links += process
            return "task-${created.size}"
        }

        override fun outcomes(
            accommodationId: String,
            taskIds: Collection<String>,
        ): List<InspectionOutcome> = emptyList()

        var cancelled = 0

        override fun cancel(
            accommodationId: String,
            reservationIds: Collection<String>,
            actor: BookingActorRef,
        ): Int {
            cancelled += reservationIds.size
            return reservationIds.size
        }
    }

    private class RecordingProcess : BookingProcessCapture {
        var link: CheckoutProcessLink? = null
        val facts = mutableListOf<CheckoutFact>()

        override fun checkedIn(fact: CheckInFact) = Unit

        override fun checkout(fact: CheckoutFact): List<CheckoutProcessLink> {
            facts += fact
            return listOfNotNull(link)
        }
    }
}
