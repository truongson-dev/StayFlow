package com.diid.stayflow.analytic.adapter.outbound

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutDesk
import com.diid.stayflow.analytic.domain.model.CheckoutMoney
import com.diid.stayflow.analytic.domain.model.CheckoutOpening
import com.diid.stayflow.analytic.domain.model.CheckoutPosition
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.CheckoutRoom
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import com.diid.stayflow.analytic.domain.model.ProcessGraph
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.ATE_ABORT
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.SCHEDULE
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle.START
import com.diid.stayflow.analytic.domain.model.ProcessNodeKind
import com.diid.stayflow.analytic.domain.model.ProcessStep
import com.diid.stayflow.analytic.domain.model.ProcessStepOrigin
import com.diid.stayflow.analytic.domain.model.ProcessTokenWalker
import com.diid.stayflow.analytic.domain.model.TimedProcessStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.CheckoutProcess as Bpmn

/** Version 2 of the checkout model as migration 0.1.32 seeds it, read by the real reader and walked by the real walker. */
class CheckoutProcessV2Test {
    private val reader = DomProcessGraphReader()
    private val t0 = Instant.parse("2026-11-07T08:00:00Z")
    private val room = CheckoutRoom("booking-1", "room-1", "r101")
    private val graph: ProcessGraph by lazy {
        val sql =
            checkNotNull(javaClass.getResourceAsStream("/db/migration/V0_1_32__pms_navigation_run_interruptions.sql"))
                .readBytes()
                .toString(Charsets.UTF_8)
        val xml = Regex("'Process_Checkout', 2, \\\$bpmn\\\$(.*?)\\\$bpmn\\\$", RegexOption.DOT_MATCHES_ALL).find(sql)!!.groupValues[1]
        reader.read(Bpmn.ID, 2, xml)
    }

    private fun at(seconds: Long) = t0.plusSeconds(seconds)

    /** One case walking the graph, as the recorder would store its events. */
    private inner class Case {
        val events = mutableListOf<ProcessEvent>()
        private var ids = 0

        private fun newId() = "i${++ids}"

        fun record(
            drafts: List<ProcessEventDraft>,
            default: Instant = t0,
        ) {
            drafts.forEach {
                val moment = it.occurredAt ?: default
                events +=
                    ProcessEvent.record(
                        "e${events.size + 1}",
                        "stayflow",
                        "hotel",
                        "0.1",
                        graph.processId,
                        graph.version,
                        "case",
                        events.size + 1,
                        it.elementId,
                        it.elementInstanceId,
                        it.lifecycle,
                        it.incomingFlowIds,
                        moment,
                        it.actorId,
                        it.attributes,
                        moment,
                    )
            }
        }

        init {
            record(CheckoutCase.start(room, "desk", t0, ::newId))
        }

        val desk get() = CheckoutDesk(events.toList())
        val case get() = CheckoutCase.rehydrate(events.toList(), room)!!

        /** A screen's step, at the second the screen says. */
        fun screen(
            element: String,
            lifecycle: ProcessLifecycle,
            seconds: Long,
            next: String? = null,
        ) = record(
            ProcessTokenWalker(
                graph,
                events.toList(),
                ::newId,
            ).apply(ProcessStep(element, lifecycle, next), ProcessStepOrigin.CLIENT, "desk", at(seconds)),
        )

        /** StayFlow's own facts, each at its own moment, as the checkout progress service applies them. */
        fun facts(steps: List<TimedProcessStep>) {
            val walker = ProcessTokenWalker(graph, events.toList(), ::newId)
            steps.forEach { planned ->
                val person = graph.node(planned.step.elementId)?.kind?.human == true
                record(walker.apply(planned.step, ProcessStepOrigin.SERVER, if (person) "desk" else null, planned.at))
                // The walker sees the events it returned itself, so one walker serves the whole plan.
            }
        }

        fun of(
            element: String,
            lifecycle: ProcessLifecycle,
        ) = events.filter { it.elementId == element && it.lifecycle == lifecycle }

        fun time(
            element: String,
            lifecycle: ProcessLifecycle,
        ) = of(element, lifecycle).single().occurredAt
    }

    private fun Case.opened(seconds: Long = 5) {
        screen(Bpmn.RECEPTION_INITIATE, START, seconds)
        facts(desk.inspectionSkipped(CheckoutOpening.RECEPTION, room.attributes, at(seconds + 10)))
    }

    @Test
    fun `the model parses with the back boundary and the key in the reception lane`() {
        val back = graph.node(Bpmn.BACK_FROM_INVOICE)!!
        assertEquals(Bpmn.PRINT_INVOICE, back.attachedToRef)
        assertTrue(back.cancelActivity)
        assertEquals("Lane_Reception", graph.node(Bpmn.RETURN_KEY)!!.lane)
        assertEquals("Lane_Guest", graph.node(Bpmn.GUEST_REQUEST_PWA)!!.lane)
        assertEquals(ProcessNodeKind.USER_TASK, graph.node(Bpmn.COLLECT_PAYMENT)!!.kind)
        assertEquals(ProcessNodeKind.USER_TASK, graph.node(Bpmn.FINALIZE_CHECKOUT)!!.kind)
    }

    @Test
    fun `a settled folio draws each desk step at its own moment and the key tick is not the finalize`() {
        val case = Case()
        case.opened()
        assertEquals(CheckoutPosition.SUMMARIZING, case.case.position)
        assertEquals(at(15), case.time(Bpmn.SUMMARIZE_CHARGES, SCHEDULE))
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        assertEquals(at(60), case.time(Bpmn.SUMMARIZE_CHARGES, COMPLETE))
        assertEquals(at(60), case.time(Bpmn.PRINT_INVOICE, SCHEDULE))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        // Nothing owed: the desk ticks the key, which settles the invoice step first.
        case.facts(case.desk.settled(CheckoutMoney(0, 0, 0, null, null), null, at(100), room.attributes))
        assertEquals(at(100), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
        assertEquals(at(100), case.time(Bpmn.RETURN_KEY, SCHEDULE))
        case.screen(Bpmn.RETURN_KEY, START, 100)
        case.screen(Bpmn.RETURN_KEY, COMPLETE, 100)
        case.screen(Bpmn.FINALIZE_CHECKOUT, START, 100)
        assertEquals(at(100), case.time(Bpmn.RETURN_KEY, START))
        assertEquals(at(100), case.time(Bpmn.RETURN_KEY, COMPLETE))
        // The later key fact draws nothing again, and the finalize ends the case at its own moment.
        assertEquals(emptyList<TimedProcessStep>(), case.desk.keyReturned(at(150), room.attributes))
        case.facts(case.desk.finalized(at(180), room.attributes))
        assertEquals(at(100), case.time(Bpmn.FINALIZE_CHECKOUT, START))
        assertEquals(at(180), case.time(Bpmn.FINALIZE_CHECKOUT, COMPLETE))
        assertNotEquals(case.time(Bpmn.RETURN_KEY, COMPLETE), case.time(Bpmn.FINALIZE_CHECKOUT, COMPLETE))
        assertEquals(CheckoutPosition.COMPLETED, case.case.position)
        assertEquals(at(180), case.time(Bpmn.END_CHECKOUT, COMPLETE))
        assertEquals(1, case.of(Bpmn.REQUEST_EINVOICE_DRAFT, COMPLETE).size)
        assertEquals(1, case.of(Bpmn.UPDATE_ROOM_NEED_CLEANING, COMPLETE).size)
    }

    @Test
    fun `going back from the payment step loops to a new charges summary`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.screen(Bpmn.PRINT_INVOICE, ATE_ABORT, 80, Bpmn.SUMMARIZE_CHARGES)
        assertEquals(CheckoutPosition.SUMMARIZING, case.case.position)
        assertEquals(2, case.of(Bpmn.SUMMARIZE_CHARGES, SCHEDULE).size)
        assertEquals(at(80), case.of(Bpmn.SUMMARIZE_CHARGES, SCHEDULE).last().occurredAt)
        assertEquals(1, case.of(Bpmn.PRINT_INVOICE, ATE_ABORT).size)
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 85)
        case.facts(case.desk.chargesSent(room.attributes, at(120)))
        assertEquals(2, case.of(Bpmn.PRINT_INVOICE, SCHEDULE).size)
        assertEquals(at(120), case.of(Bpmn.PRINT_INVOICE, SCHEDULE).last().occurredAt)
        val instances = case.of(Bpmn.PRINT_INVOICE, SCHEDULE).map { it.elementInstanceId }.toSet()
        assertEquals(2, instances.size)
        assertEquals(CheckoutPosition.DESK, case.case.position)
    }

    @Test
    fun `the payment step shown while the summary waits again accepts the charges as they stand`() {
        val case = Case()
        case.opened()
        // The charges were never sent: the payment step is not the next one, nothing is accepted.
        assertEquals(emptyList<TimedProcessStep>(), case.desk.chargesAccepted(at(40)))
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes + ("lines" to 3), at(60)))
        assertEquals(emptyList<TimedProcessStep>(), case.desk.chargesAccepted(at(61)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.screen(Bpmn.PRINT_INVOICE, ATE_ABORT, 80, Bpmn.SUMMARIZE_CHARGES)

        // Scheduled again, not started: accepting starts it first.
        val accepted = case.desk.chargesAccepted(at(200))
        assertEquals(listOf(START, COMPLETE), accepted.map { it.step.lifecycle })
        assertEquals(setOf(at(200)), accepted.map { it.at }.toSet())
        case.facts(accepted)
        assertEquals(listOf(at(60), at(200)), case.of(Bpmn.SUMMARIZE_CHARGES, COMPLETE).map { it.occurredAt })
        assertEquals(3, case.of(Bpmn.SUMMARIZE_CHARGES, COMPLETE).last().attributes["lines"])
        assertEquals(at(200), case.of(Bpmn.PRINT_INVOICE, SCHEDULE).last().occurredAt)
        assertEquals(CheckoutPosition.DESK, case.case.position)
        case.screen(Bpmn.PRINT_INVOICE, START, 201)
    }

    @Test
    fun `the invoice step is due since the first time the charges were sent, however often they are sent again`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.screen(Bpmn.PRINT_INVOICE, ATE_ABORT, 80, Bpmn.SUMMARIZE_CHARGES)
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 85)
        case.facts(case.desk.chargesSent(room.attributes, at(120)))
        assertEquals(at(60), case.desk.invoiceDueAt)
    }

    @Test
    fun `an invoice never printed completes at the first payment and a later print draws nothing`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        val money = CheckoutMoney(500, 0, 0, at(90), at(95))
        case.facts(case.desk.settled(money, null, at(200), room.attributes))
        assertEquals(at(90), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
        assertEquals(at(90), case.time(Bpmn.COLLECT_PAYMENT, START))
        assertEquals(at(95), case.time(Bpmn.COLLECT_PAYMENT, COMPLETE))
        assertEquals(at(95), case.time(Bpmn.RETURN_KEY, SCHEDULE))
        assertEquals(emptyList<TimedProcessStep>(), case.desk.invoicePrinted(at(150), at(90), room.attributes))
        assertEquals(emptyList<TimedProcessStep>(), case.desk.settled(money, at(150), at(200), room.attributes))
    }

    @Test
    fun `an invoice printed before any payment completes at the print and a later payment does not redraw it`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.facts(case.desk.invoicePrinted(at(70), null, room.attributes))
        assertEquals(at(70), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
        case.facts(case.desk.settled(CheckoutMoney(500, 0, 0, at(90), at(95)), at(70), at(200), room.attributes))
        assertEquals(1, case.of(Bpmn.PRINT_INVOICE, COMPLETE).size)
        assertEquals(at(70), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
        assertEquals(at(70), case.time(Bpmn.COLLECT_PAYMENT, START))
        assertEquals(at(95), case.time(Bpmn.COLLECT_PAYMENT, COMPLETE))
    }

    @Test
    fun `an invoice printed after a payment completes at that payment`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.facts(case.desk.invoicePrinted(at(150), at(90), room.attributes))
        assertEquals(at(90), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
    }

    @Test
    fun `a balance with nothing owed completes the invoice step at the key tick`() {
        val case = Case()
        case.opened()
        case.screen(Bpmn.SUMMARIZE_CHARGES, START, 20)
        case.facts(case.desk.chargesSent(room.attributes, at(60)))
        case.screen(Bpmn.PRINT_INVOICE, START, 65)
        case.facts(case.desk.settled(CheckoutMoney(0, 0, 0, null, null), null, at(120), room.attributes))
        assertEquals(at(120), case.time(Bpmn.PRINT_INVOICE, COMPLETE))
        assertEquals(0, case.of(Bpmn.COLLECT_PAYMENT, START).size)
    }

    @Test
    fun `a room checked out alone ends past the invoice and the payment`() {
        val case = Case()
        case.screen(Bpmn.RECEPTION_CHECK_OUT_ROOM, START, 5)
        case.facts(case.desk.inspectionSkipped(CheckoutOpening.ROOM, room.attributes, at(15)))
        case.facts(case.desk.roomCheckedOut(at(40), room.attributes))
        assertEquals(CheckoutPosition.COMPLETED, case.case.position)
        assertEquals(0, case.of(Bpmn.PRINT_INVOICE, SCHEDULE).size)
        assertEquals(at(40), case.time(Bpmn.UPDATE_ROOM_NEED_CLEANING, COMPLETE))
    }

    @Test
    fun `the guest opens the request when confirming and the desk reuses that case`() {
        val case = Case()
        case.record(
            ProcessTokenWalker(graph, case.events.toList(), { "g1" })
                .apply(ProcessStep(Bpmn.GUEST_REQUEST_PWA, START), ProcessStepOrigin.CLIENT, "guest", at(3)),
        )
        // The guest cancels nothing here: the server fact of the request completes the opener.
        case.facts(case.desk.openerSteps(CheckoutOpening.GUEST, room.attributes, at(8)))
        assertEquals(at(3), case.time(Bpmn.GUEST_REQUEST_PWA, START))
        assertEquals(at(8), case.time(Bpmn.GUEST_REQUEST_PWA, COMPLETE))
        assertEquals(CheckoutPosition.AWAITING_CHOICE, case.case.position)
        // The desk then chooses; the guest's opener is already done, so no desk opener is drawn.
        case.facts(case.desk.inspectionSkipped(CheckoutOpening.RECEPTION, room.attributes, at(20)))
        assertEquals(0, case.of(Bpmn.RECEPTION_INITIATE, COMPLETE).size)
        assertEquals(CheckoutPosition.SUMMARIZING, case.case.position)
    }

    @Test
    fun `reception opening started on screen is completed by the choice and sending to inspection reaches the broadcast`() {
        val case = Case()
        case.screen(Bpmn.RECEPTION_INITIATE, START, 5)
        case.facts(case.desk.inspectionRequested(CheckoutOpening.RECEPTION, room.attributes, at(12)))
        assertEquals(at(5), case.time(Bpmn.RECEPTION_INITIATE, START))
        assertEquals(at(12), case.time(Bpmn.RECEPTION_INITIATE, COMPLETE))
        assertEquals(1, case.of(Bpmn.BROADCAST_HOUSEKEEPING, START).size)
        assertEquals(CheckoutPosition.AWAITING_FIRST, case.case.position)
    }

    @Test
    fun `an inspection already done goes straight to the charges summary marked as reused`() {
        val case = Case()
        case.screen(Bpmn.RECEPTION_INITIATE, START, 5)
        case.facts(case.desk.inspectionRequested(CheckoutOpening.RECEPTION, room.attributes, at(12)))
        case.record(case.case.inspectedBefore(at(12)) { "r${case.events.size}" }, at(12))
        assertEquals(CheckoutPosition.SUMMARIZING, case.case.position)
        assertEquals(1, case.of(Bpmn.SUMMARIZE_CHARGES, SCHEDULE).size)
        assertTrue(case.events.any { it.elementId == Bpmn.CHECK_ROOM && it.attributes["reused_inspection"] == true })
    }

    @Test
    fun `the escalated reception assignment is scheduled and started and completed by the assigning fact`() {
        val case = Case()
        case.screen(Bpmn.RECEPTION_INITIATE, START, 5)
        case.facts(case.desk.inspectionRequested(CheckoutOpening.RECEPTION, room.attributes, at(12)))
        case.record(
            case.case.inspection(
                com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.REMINDED,
                "task",
                null,
                null,
                null,
                at(30),
            ) {
                "r1"
            },
            at(30),
        )
        case.record(
            case.case.inspection(
                com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.ESCALATED,
                "task",
                null,
                null,
                null,
                at(50),
            ) {
                "r2"
            },
            at(50),
        )
        assertEquals(at(50), case.time(Bpmn.RECEPTION_ASSIGN, SCHEDULE))
        assertEquals(0, case.of(Bpmn.RECEPTION_ASSIGN, START).size)
        assertEquals(CheckoutPosition.AWAITING_RECEPTION, case.case.position)
        case.record(
            case.case.inspection(
                com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.CLAIMED,
                "task",
                "desk",
                "staff",
                null,
                at(70),
            ) {
                "r3"
            },
            at(70),
        )
        assertEquals(at(70), case.time(Bpmn.RECEPTION_ASSIGN, START))
        assertEquals(at(70), case.time(Bpmn.RECEPTION_ASSIGN, COMPLETE))
    }

    @Test
    fun `a step that does not fit the process is refused as a conflict`() {
        val case = Case()
        val refused =
            runCatching { case.screen(Bpmn.RETURN_KEY, START, 9) }.exceptionOrNull()
        assertTrue(refused is AnalyticFailure)
    }
}
