package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.CheckoutCase
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.ASSIGNED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.CLAIMED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.COMPLETED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.DISPATCHED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.ESCALATED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.REASSIGNED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.RELEASED
import com.diid.stayflow.analytic.domain.model.CheckoutInspectionStep.REMINDED
import com.diid.stayflow.analytic.domain.model.CheckoutOpening
import com.diid.stayflow.analytic.domain.model.CheckoutPosition
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.CheckoutRoom
import com.diid.stayflow.analytic.domain.model.CheckoutSettlement
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class CheckoutCaseTest {
    private val start = Instant.parse("2026-09-26T03:00:00Z")
    private var now = start
    private val room = CheckoutRoom("booking", "booking-room", "room")
    private val events = mutableListOf<ProcessEvent>()
    private var ids = 0
    private val newId = { "id-${++ids}" }

    private fun append(
        drafts: List<ProcessEventDraft>,
        processId: String = CheckoutProcess.ID,
    ): List<ProcessEventDraft> {
        drafts.forEach {
            events +=
                ProcessEvent.record(
                    newId(),
                    "stayflow",
                    "hotel",
                    "0.1",
                    processId,
                    1,
                    "case",
                    events.size + 1,
                    it.elementId,
                    it.elementInstanceId,
                    it.lifecycle,
                    it.incomingFlowIds,
                    it.occurredAt ?: now,
                    it.actorId,
                    it.attributes,
                    now,
                )
        }
        return drafts
    }

    private fun case() = CheckoutCase.rehydrate(events)!!

    private fun path(drafts: List<ProcessEventDraft>) =
        drafts.map { "${it.elementId}:${it.lifecycle}:${it.incomingFlowIds.joinToString()}" }

    private val booking = mapOf<String, Any?>("booking_rooms" to 2)

    /** Opens the case, then draws reception's choice: [inspectionRequired] true sends the room, false skips, null leaves it open. */
    private fun open(
        inspectionRequired: Boolean? = true,
        opening: CheckoutOpening = CheckoutOpening.GUEST,
    ): List<ProcessEventDraft> {
        val opened = append(CheckoutCase.open(room, opening, "actor", now, newId, booking))
        val chosen =
            when (inspectionRequired) {
                true -> append(case().inspectionRequested(booking, "actor", now, newId))
                false -> append(case().inspectionSkipped(booking, "actor", now, newId))
                null -> emptyList()
            }
        return opened + chosen
    }

    private fun inspect(
        step: CheckoutInspectionStep,
        actorId: String? = "housekeeper",
        staffId: String? = null,
        previousStaffId: String? = null,
    ) = append(case().inspection(step, "task", actorId, staffId, previousStaffId, now, newId))

    private fun later(seconds: Long) {
        now = now.plusSeconds(seconds)
    }

    private fun settlement(
        collected: Long = 0,
        transferred: Long = 0,
        refunded: Long = 0,
        lastMovementAt: Instant? = null,
        invoicePrintedAt: Instant? = null,
        keyReturnedAt: Instant = now,
    ) = CheckoutSettlement(invoicePrintedAt, collected, transferred, refunded, lastMovementAt, keyReturnedAt)

    /** Opens without inspection and records the charges: the case waits at the invoice step started at [start]. */
    private fun invoicing() {
        open(false, CheckoutOpening.RECEPTION)
        append(case().chargesRecorded(mapOf("lines" to 1), "clerk", now, newId))
    }

    @Test fun `inspection observations leave the room checking until its original activity completes`() {
        open()
        inspect(CLAIMED, "worker")
        val active = events.last()
        for (signal in listOf(CheckoutInspectionStep.PROCESSING_REMINDED, CheckoutInspectionStep.PROCESSING_OVERDUE)) {
            val observation = inspect(signal, actorId = null, staffId = "worker").single()
            assertEquals(com.diid.stayflow.analytic.domain.model.ProcessLifecycle.OBSERVE, observation.lifecycle)
            assertEquals(active.elementInstanceId, observation.elementInstanceId)
            assertEquals(CheckoutPosition.CHECKING, case().position)
        }
        inspect(COMPLETED, "worker")
        assertEquals(CheckoutPosition.SUMMARIZING, case().position)
        assertTrue(inspect(CheckoutInspectionStep.PROCESSING_OVERDUE).isEmpty())
    }

    @Test fun `a guest's checkout with inspection is broadcast to housekeeping and waits for the first assignment`() {
        val drafts = open()
        assertEquals(
            listOf(
                "Start_CheckoutRequest:COMPLETE:",
                "Gateway_CheckoutTrigger:COMPLETE:Flow_24",
                "Task_GuestRequestPWA:START:Flow_01",
                "Task_GuestRequestPWA:COMPLETE:",
                "Gateway_MergeTrigger:COMPLETE:Flow_27",
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Task_BroadcastHousekeeping:START:Flow_02",
                "Task_BroadcastHousekeeping:COMPLETE:",
                "Gateway_WaitFirstAssignment:COMPLETE:Flow_03",
            ),
            path(drafts),
        )
        assertTrue(drafts.all { it.attributes - "trigger" - "inspection_required" == room.attributes + ("booking_rooms" to 2) })
        assertEquals("guest", drafts.first().attributes["trigger"])
        assertEquals(true, drafts.single { it.elementId == "Gateway_InspectionRequired" }.attributes["inspection_required"])
        assertEquals(CheckoutPosition.AWAITING_FIRST, case().position)
        assertEquals(room, case().room)
        assertNull(case().invoiceStartedAt)
        assertNull(CheckoutCase.rehydrate(emptyList()))
    }

    @Test fun `the desk's or the room's checkout without inspection goes straight to the charges`() {
        assertEquals(
            listOf(
                "Start_CheckoutRequest:COMPLETE:",
                "Gateway_CheckoutTrigger:COMPLETE:Flow_24",
                "Task_ReceptionInitiate:START:Flow_25",
                "Task_ReceptionInitiate:COMPLETE:",
                "Gateway_MergeTrigger:COMPLETE:Flow_28",
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Gateway_MergeInspection:COMPLETE:Flow_31",
                "Task_SummarizeCharges:START:Flow_35",
            ),
            path(open(false, CheckoutOpening.RECEPTION)),
        )
        assertEquals(CheckoutPosition.SUMMARIZING, case().position)
        val lone = CheckoutCase.open(room, CheckoutOpening.ROOM, "clerk", now, newId)
        assertEquals(
            listOf("Task_ReceptionCheckOutRoom:START:Flow_26", "Gateway_MergeTrigger:COMPLETE:Flow_29"),
            path(lone).slice(2..4 step 2),
        )
        assertTrue(lone.none { it.attributes.containsKey("booking_rooms") })
    }

    @Test fun `the inspection is reminded, claimed, released, claimed again, reassigned and completed`() {
        open()
        val task = mapOf("task_id" to "task")
        val reminded = inspect(REMINDED, null)
        assertEquals(
            listOf(
                "Event_ReminderDue:COMPLETE:Flow_05",
                "Task_SendReminder:START:Flow_07",
                "Task_SendReminder:COMPLETE:",
                "Gateway_WaitSecondAssignment:COMPLETE:Flow_08",
            ),
            path(reminded),
        )
        assertTrue(reminded.all { it.attributes == room.attributes + task })
        assertEquals(CheckoutPosition.AWAITING_SECOND, case().position)
        // A late or stray step is not drawn.
        assertEquals(emptyList<ProcessEventDraft>(), inspect(REMINDED, null))
        assertEquals(emptyList<ProcessEventDraft>(), inspect(RELEASED))
        assertEquals(emptyList<ProcessEventDraft>(), inspect(COMPLETED))
        assertEquals(
            listOf("Event_AssignedSecond:COMPLETE:Flow_09", "Gateway_MergeAssignment:COMPLETE:Flow_11", "Task_CheckRoom:START:Flow_34"),
            path(inspect(CLAIMED, "housekeeper")),
        )
        assertEquals(CheckoutPosition.CHECKING, case().position)
        val checking = events.last().elementInstanceId
        val released = inspect(RELEASED, null, previousStaffId = "housekeeper").single()
        assertEquals("Task_CheckRoom:SUSPEND:", path(listOf(released)).single())
        assertEquals(checking, released.elementInstanceId)
        assertEquals("housekeeper", released.attributes["from_staff_id"])
        assertEquals(CheckoutPosition.SUSPENDED, case().position)
        assertEquals(listOf("Task_CheckRoom:RESUME:"), path(inspect(CLAIMED, "other")))
        assertEquals(CheckoutPosition.CHECKING, case().position)
        val reassigned = inspect(REASSIGNED, "lead", "third", "other").single()
        assertEquals("Task_CheckRoom:REASSIGN:", path(listOf(reassigned)).single())
        assertEquals(mapOf("assignee_id" to "third", "from_staff_id" to "other"), reassigned.attributes - room.attributes.keys - "task_id")
        assertEquals(CheckoutPosition.CHECKING, case().position)
        val completed = inspect(COMPLETED, "third")
        assertEquals(
            listOf("Task_CheckRoom:COMPLETE:", "Gateway_MergeInspection:COMPLETE:Flow_15", "Task_SummarizeCharges:START:Flow_35"),
            path(completed),
        )
        assertTrue(completed.all { it.elementInstanceId != checking || it.lifecycle.name == "COMPLETE" })
        assertEquals(checking, completed.first().elementInstanceId)
        assertEquals(CheckoutPosition.SUMMARIZING, case().position)
        // The inspection outliving its step draws nothing more.
        CheckoutInspectionStep.entries.forEach { assertEquals(emptyList<ProcessEventDraft>(), inspect(it)) }
    }

    @Test fun `escalation hands the inspection to reception, who assigns it, or a housekeeper claims it first`() {
        open()
        assertEquals(
            listOf(
                "Event_ReminderDue:COMPLETE:Flow_05",
                "Task_SendReminder:START:Flow_07",
                "Task_SendReminder:COMPLETE:",
                "Gateway_WaitSecondAssignment:COMPLETE:Flow_08",
                "Event_EscalationDue:COMPLETE:Flow_10",
                "Task_NotifyReception:START:Flow_12",
                "Task_NotifyReception:COMPLETE:",
                "Task_ReceptionAssign:START:Flow_13",
            ),
            path(inspect(ESCALATED, null)),
        )
        assertTrue(events.filter { it.elementId == "Task_SendReminder" }.all { it.attributes["reminder_skipped"] == true })
        assertEquals(CheckoutPosition.AWAITING_RECEPTION, case().position)
        val claimed = inspect(CLAIMED, "housekeeper")
        assertEquals(
            listOf(
                "Task_ReceptionAssign:COMPLETE:",
                "Gateway_ReceptionDecision:COMPLETE:Flow_32",
                "Gateway_MergeAssignment:COMPLETE:Flow_14",
                "Task_CheckRoom:START:Flow_34",
            ),
            path(claimed),
        )
        assertEquals(true, claimed.first().attributes["self_claimed"])

        // Reception dispatching before the deadline marks the timers it skipped.
        events.clear()
        open()
        val dispatched = inspect(DISPATCHED, "clerk", "housekeeper")
        assertEquals(
            listOf(
                "Task_ReceptionAssign:COMPLETE:",
                "Gateway_ReceptionDecision:COMPLETE:Flow_32",
                "Gateway_MergeAssignment:COMPLETE:Flow_14",
            ),
            path(dispatched).drop(8).take(3),
        )
        assertEquals(true, dispatched.single { it.elementId == "Event_EscalationDue" }.attributes["escalation_skipped"])
        assertEquals("housekeeper", dispatched.last().actorId)
        assertEquals("housekeeper", dispatched.last { it.elementId == "Task_ReceptionAssign" }.attributes["assignee_id"])

        // A late assignment from the second wait keeps its escalation; at a suspended check it hands the room over.
        events.clear()
        open()
        inspect(REMINDED, null)
        val assigned = inspect(ASSIGNED, "clerk", "housekeeper")
        assertEquals("Event_EscalationDue:COMPLETE:Flow_10", path(assigned).first())
        assertTrue(assigned.none { it.attributes.containsKey("escalation_skipped") })
        inspect(RELEASED, null, previousStaffId = "housekeeper")
        assertEquals(listOf("Task_CheckRoom:REASSIGN:", "Task_CheckRoom:RESUME:"), path(inspect(ASSIGNED, "clerk", "other", "housekeeper")))
        assertEquals("other", events.last().actorId)
    }

    @Test fun `the case waits at the merge until reception chooses, and the choice is drawn once`() {
        val opened = open(null)
        assertEquals("Gateway_MergeTrigger:COMPLETE:Flow_27", path(opened).last())
        assertTrue(opened.none { it.elementId == "Gateway_InspectionRequired" })
        assertEquals(CheckoutPosition.AWAITING_CHOICE, case().position)
        // A task event for a room nobody sent to inspection is not drawn.
        assertEquals(emptyList<ProcessEventDraft>(), inspect(CLAIMED))

        val sent = append(case().inspectionRequested(booking, "clerk", now, newId))
        assertEquals(
            listOf(
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Task_BroadcastHousekeeping:START:Flow_02",
                "Task_BroadcastHousekeeping:COMPLETE:",
                "Gateway_WaitFirstAssignment:COMPLETE:Flow_03",
            ),
            path(sent),
        )
        assertEquals(true, sent.first().attributes["inspection_required"])
        assertEquals("clerk", sent.first().actorId)
        assertEquals(CheckoutPosition.AWAITING_FIRST, case().position)
        assertEquals(emptyList<ProcessEventDraft>(), case().inspectionRequested(booking, "clerk", now, newId))
    }

    @Test fun `skipping the inspection takes the no branch to the charges and is drawn once`() {
        open(null)
        val skipped = append(case().inspectionSkipped(booking, "clerk", now, newId))
        assertEquals(
            listOf(
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Gateway_MergeInspection:COMPLETE:Flow_31",
                "Task_SummarizeCharges:START:Flow_35",
            ),
            path(skipped),
        )
        assertEquals(false, skipped.first().attributes["inspection_required"])
        assertEquals(CheckoutPosition.SUMMARIZING, case().position)
        assertEquals(emptyList<ProcessEventDraft>(), case().inspectionSkipped(booking, "clerk", now, newId))
        assertEquals(emptyList<ProcessEventDraft>(), case().inspectionRequested(booking, "clerk", now, newId))
    }

    @Test fun `skipping an open inspection leaves the housekeeping lane along flows the checkout model has`() {
        val reaches =
            listOf<Pair<() -> Any, List<String>>>(
                { open() } to RECEPTION_TAKES_OVER,
                {
                    open()
                    inspect(REMINDED, null)
                } to RECEPTION_TAKES_OVER,
                {
                    open()
                    inspect(ESCALATED, null)
                } to RECEPTION_TAKES_OVER,
                {
                    open()
                    inspect(CLAIMED)
                } to ROOM_CHECK_WITHDRAWN,
                {
                    open()
                    inspect(CLAIMED)
                    inspect(RELEASED, null)
                } to ROOM_CHECK_WITHDRAWN,
            )
        for ((reach, expected) in reaches) {
            events.clear()
            reach()
            val skipped = append(case().inspectionSkipped(booking, "clerk", now, newId))
            assertEquals(expected, path(skipped).takeLast(expected.size))
            assertTrue(skipped.none { it.lifecycle == com.diid.stayflow.analytic.domain.model.ProcessLifecycle.PI_ABORT })
            assertEquals(CheckoutPosition.SUMMARIZING, case().position)
            assertFollowsModel()
        }
    }

    @Test fun `every path to the charges, with or without an inspection, is a path of the seeded checkout model`() {
        open(false, CheckoutOpening.RECEPTION)
        assertFollowsModel()
        events.clear()
        open()
        inspect(CLAIMED)
        inspect(COMPLETED)
        assertFollowsModel()
    }

    /** Each event enters its element along a model flow that leaves the element the token came from. */
    private fun assertFollowsModel() {
        val xml =
            checkNotNull(javaClass.getResourceAsStream("/db/migration/V0_1_3__allow_guest_qr_ready_notifications.sql"))
                .readBytes()
                .toString(Charsets.UTF_8)
        val process = xml.substringAfter("<bpmn:process id=\"Process_Checkout\"").substringBefore("</bpmn:process>")
        val flows =
            Regex("<bpmn:sequenceFlow id=\"(\\w+)\"[^>]*sourceRef=\"(\\w+)\" targetRef=\"(\\w+)\"")
                .findAll(process)
                .associate { it.groupValues[1] to (it.groupValues[2] to it.groupValues[3]) }
        assertTrue(flows.containsKey(CheckoutProcess.FLOW_INSPECTION_NO), "the seeded model is read")
        var from: String? = null
        var at: String? = null
        for (event in events) {
            if (event.elementId != at) {
                from = at
                at = event.elementId
            }
            for (flow in event.incomingFlowIds) {
                val (source, target) = flows.getValue(flow)
                assertEquals(event.elementId, target, "$flow enters ${event.elementId}")
                assertEquals(from, source, "$flow leaves $source, but the token came from $from, entering ${event.elementId}")
            }
        }
    }

    @Test fun `charges recorded before any choice go on without an inspection`() {
        open(null, CheckoutOpening.RECEPTION)
        val drafts = append(case().chargesRecorded(mapOf("lines" to 1), "clerk", now, newId))
        assertEquals(
            listOf(
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Gateway_MergeInspection:COMPLETE:Flow_31",
                "Task_SummarizeCharges:START:Flow_35",
            ),
            path(drafts).take(3),
        )
        assertEquals(false, drafts.first().attributes["inspection_required"])
        assertEquals(CheckoutPosition.INVOICING, case().position)
    }

    @Test fun `a completed inspection reused by a new checkout is drawn as inspected before`() {
        open()
        val drafts = append(case().inspectedBefore(now, newId))
        assertEquals(
            listOf(
                "Event_AssignedFirst:COMPLETE:Flow_04",
                "Gateway_MergeAssignment:COMPLETE:Flow_06",
                "Task_CheckRoom:START:Flow_34",
                "Task_CheckRoom:COMPLETE:",
                "Gateway_MergeInspection:COMPLETE:Flow_15",
                "Task_SummarizeCharges:START:Flow_35",
            ),
            path(drafts),
        )
        assertTrue(drafts.all { it.actorId == null && it.attributes["reused_inspection"] == true })
        assertEquals(emptyList<ProcessEventDraft>(), case().inspectedBefore(now, newId))
    }

    @Test fun `the balance gateway takes the branch the money moved since the invoice step began`() {
        val branches =
            listOf(
                settlement(collected = 100) to "Task_CollectPayment:START:Flow_18",
                settlement(collected = 100, transferred = 300) to "Task_TransferToReceivable:START:Flow_38",
                settlement(collected = 100, refunded = 150) to "Task_RefundPayment:START:Flow_39",
                settlement(collected = 100, refunded = 100) to "Gateway_MergePayment:COMPLETE:Flow_20",
            )
        for ((money, branch) in branches) {
            events.clear()
            now = start
            invoicing()
            assertEquals(CheckoutPosition.INVOICING, case().position)
            assertEquals(start, case().invoiceStartedAt)
            later(600)
            val drafts = append(case().keyReturned(mapOf("booking_rooms" to 2), money.copy(keyReturnedAt = now), "clerk", now, newId))
            val drawn = path(drafts)
            assertEquals(listOf("Task_PrintInvoiceConfirm:COMPLETE:", "Gateway_Balance:COMPLETE:Flow_37", branch), drawn.take(3))
            assertEquals(
                listOf("Task_ReturnKey:START:Flow_21", "Task_ReturnKey:COMPLETE:", "Task_FinalizeCheckout:START:Flow_22"),
                drawn.takeLast(3),
            )
            assertEquals(if (branch.startsWith("Gateway")) 6 else 8, drawn.size)
            assertEquals(CheckoutPosition.FINALIZING, case().position)
            assertEquals(false, drafts.first().attributes["invoice_printed"])
        }
        // Not drawn outside the invoice step.
        assertEquals(emptyList<ProcessEventDraft>(), case().keyReturned(emptyMap(), settlement(), "clerk", now, newId))
    }

    @Test fun `settlement steps are back-dated to when they happened, never before the invoice step or after now`() {
        invoicing()
        val printed = start.plusSeconds(120)
        val paid = start.plusSeconds(300)
        later(900)
        val drafts =
            append(
                case().keyReturned(
                    emptyMap(),
                    settlement(collected = 100, lastMovementAt = paid, invoicePrintedAt = printed, keyReturnedAt = start.plusSeconds(200)),
                    "clerk",
                    now,
                    newId,
                ),
            )
        val at = drafts.map { "${it.elementId}:${it.lifecycle}" to it.occurredAt }
        assertEquals(
            listOf(
                "Task_PrintInvoiceConfirm:COMPLETE" to printed,
                "Gateway_Balance:COMPLETE" to printed,
                "Task_CollectPayment:START" to printed,
                "Task_CollectPayment:COMPLETE" to paid,
                "Gateway_MergePayment:COMPLETE" to paid,
                "Task_ReturnKey:START" to paid,
                // The key came back before the payment: drawn at the payment, flagged.
                "Task_ReturnKey:COMPLETE" to paid,
                "Task_FinalizeCheckout:START" to paid,
            ),
            at,
        )
        assertEquals(
            true,
            drafts
                .single {
                    it.elementId == "Task_ReturnKey" && it.lifecycle.name == "COMPLETE"
                }.attributes["key_returned_before_settlement"],
        )
        assertEquals(true, drafts.first().attributes["invoice_printed"])
        // Stamps in the future are clamped to now (null: the call's own time).
        events.clear()
        now = start
        invoicing()
        later(60)
        val future = now.plusSeconds(3600)
        val clamped =
            case().keyReturned(
                emptyMap(),
                settlement(collected = 1, lastMovementAt = future, invoicePrintedAt = future),
                "clerk",
                now,
                newId,
            )
        assertTrue(clamped.all { it.occurredAt == null })
    }

    @Test fun `finalize requests the e-invoice draft, turns the room dirty and ends, a pending refund settled first`() {
        invoicing()
        append(case().keyReturned(emptyMap(), settlement(), "clerk", now, newId))
        val finalized = append(case().finalized(mapOf("booking_rooms" to 2), null, "clerk", now, newId))
        assertEquals(
            listOf(
                "Task_FinalizeCheckout:COMPLETE:",
                "Task_RequestEinvoiceDraft:START:Flow_42",
                "Task_RequestEinvoiceDraft:COMPLETE:",
                "Gateway_MergeScope:COMPLETE:Flow_43",
                "Task_UpdateRoomNeedCleaning:START:Flow_44",
                "Task_UpdateRoomNeedCleaning:COMPLETE:",
                "End_Checkout:COMPLETE:Flow_23",
            ),
            path(finalized),
        )
        assertTrue(finalized.all { it.attributes["booking_rooms"] == 2 })
        assertEquals(CheckoutPosition.COMPLETED, case().position)
        assertEquals(emptyList<ProcessEventDraft>(), case().finalized(emptyMap(), null, "clerk", now, newId))
        assertEquals(emptyList<ProcessEventDraft>(), case().abort(emptyMap(), "x", null, now, newId))

        // The key came back while a refund was owed: the refund branch is drawn at finalize, before the end.
        events.clear()
        now = start
        invoicing()
        later(60)
        val refunded = path(append(case().finalized(emptyMap(), settlement(collected = 0, refunded = 50), "clerk", now, newId)))
        assertEquals("Task_RefundPayment:START:Flow_39", refunded[2])
        assertEquals("End_Checkout:COMPLETE:Flow_23", refunded.last())
        assertEquals(CheckoutPosition.COMPLETED, case().position)
    }

    @Test fun `a stay ending where the checkout cannot be drawn from aborts the case out of sync at its token`() {
        open()
        inspect(CLAIMED)
        val aborted = case().finalized(emptyMap(), null, "clerk", now, newId).single()
        assertEquals("Task_CheckRoom:PI_ABORT:", path(listOf(aborted)).single())
        assertEquals(CheckoutCase.REASON_OUT_OF_SYNC, aborted.attributes["reason"])
        // Invoicing without a settlement (no movement could be read) is out of sync too.
        events.clear()
        invoicing()
        assertEquals("Task_PrintInvoiceConfirm:PI_ABORT:", path(case().finalized(emptyMap(), null, "clerk", now, newId)).single())
    }

    @Test fun `cancelling aborts the token where it waits`() {
        val tokens =
            listOf<Pair<() -> Any, String>>(
                { open(null) } to "Gateway_MergeTrigger",
                { open() } to "Gateway_WaitFirstAssignment",
                {
                    open()
                    inspect(REMINDED, null)
                } to "Gateway_WaitSecondAssignment",
                {
                    open()
                    inspect(ESCALATED, null)
                } to "Task_ReceptionAssign",
                {
                    open()
                    inspect(CLAIMED)
                } to "Task_CheckRoom",
                {
                    open()
                    inspect(CLAIMED)
                    inspect(RELEASED, null)
                } to "Task_CheckRoom",
                { open(false) } to "Task_SummarizeCharges",
                { invoicing() } to "Task_PrintInvoiceConfirm",
                {
                    invoicing()
                    append(case().keyReturned(emptyMap(), settlement(), "clerk", now, newId))
                } to "Task_FinalizeCheckout",
            )
        for ((reach, token) in tokens) {
            events.clear()
            reach()
            val waiting = events.last { it.elementId == token }.elementInstanceId
            val abort =
                append(
                    case().abort(mapOf("booking_rooms" to 2), CheckoutCase.REASON_CHECKOUT_CANCELLED, "clerk", now, newId),
                ).single()
            assertEquals("$token:PI_ABORT:", path(listOf(abort)).single())
            assertEquals(waiting, abort.elementInstanceId)
            assertEquals(CheckoutCase.REASON_CHECKOUT_CANCELLED, abort.attributes["reason"])
            assertEquals(CheckoutPosition.ABORTED, case().position)
            assertEquals(emptyList<ProcessEventDraft>(), case().abort(emptyMap(), CheckoutCase.REASON_PMS_CHECKOUT, null, now, newId))
        }
    }

    @Test fun `a room checked out alone skips invoice and payment, drawing a finished inspection as reused and no choice as skipped`() {
        val tail =
            listOf(
                "Task_SummarizeCharges:COMPLETE:",
                "Gateway_CheckoutScope:COMPLETE:Flow_16",
                "Gateway_MergeScope:COMPLETE:Flow_36",
                "Task_UpdateRoomNeedCleaning:START:Flow_44",
                "Task_UpdateRoomNeedCleaning:COMPLETE:",
                "End_Checkout:COMPLETE:Flow_23",
            )
        open(false, CheckoutOpening.ROOM)
        val alone = append(case().roomCheckedOut(mapOf<String, Any?>("lines" to 2, "late_surcharge" to 0L), "clerk", now, newId))
        assertEquals(tail, path(alone))
        assertEquals("room", alone[1].attributes["scope"])
        assertEquals(2, alone.first().attributes["lines"])
        assertEquals(CheckoutPosition.COMPLETED, case().position)

        events.clear()
        open()
        val reused = path(case().roomCheckedOut(emptyMap(), "clerk", now, newId))
        assertEquals(listOf("Event_AssignedFirst:COMPLETE:Flow_04", "Gateway_MergeAssignment:COMPLETE:Flow_06"), reused.take(2))
        assertEquals(tail, reused.takeLast(6))

        // A room nobody chose an inspection for goes on without one.
        events.clear()
        open(null, CheckoutOpening.ROOM)
        val undecided = case().roomCheckedOut(emptyMap(), "clerk", now, newId)
        assertEquals(
            listOf(
                "Gateway_InspectionRequired:COMPLETE:Flow_30",
                "Gateway_MergeInspection:COMPLETE:Flow_31",
                "Task_SummarizeCharges:START:Flow_35",
            ),
            path(undecided).take(3),
        )
        assertEquals(false, undecided.first().attributes["inspection_required"])
        assertEquals(tail.takeLast(5), path(undecided).takeLast(5))

        // An inspection in progress cannot be drawn ended.
        events.clear()
        open()
        inspect(CLAIMED)
        assertEquals("Task_CheckRoom:PI_ABORT:", path(case().roomCheckedOut(emptyMap(), "clerk", now, newId)).single())
    }

    @Test fun `only a recorded checkout case is rehydrated and a settlement never moves negative money`() {
        append(
            listOf(
                ProcessEventDraft(
                    "StartEvent_ServiceNeeded",
                    "x",
                    com.diid.stayflow.analytic.domain.model.ProcessLifecycle.COMPLETE,
                    emptyList(),
                    null,
                ),
            ),
            GuestServiceRequestProcess.ID,
        )
        assertEquals(AnalyticFailureKind.INVALID_INPUT, assertThrows(AnalyticFailure::class.java) { case() }.kind)
        assertEquals(AnalyticFailureKind.INVALID_INPUT, assertThrows(AnalyticFailure::class.java) { settlement(collected = -1) }.kind)
        assertEquals(AnalyticFailureKind.INVALID_INPUT, assertThrows(AnalyticFailure::class.java) { CheckoutOpening.parse("desk") }.kind)
        assertEquals(
            AnalyticFailureKind.INVALID_INPUT,
            assertThrows(AnalyticFailure::class.java) { CheckoutRoom("booking", "", "room") }.kind,
        )
        assertNull(CheckoutInspectionStep.parse("cancelled"))
        events.clear()
        open()
        assertEquals(
            AnalyticFailureKind.INVALID_INPUT,
            assertThrows(AnalyticFailure::class.java) { case().requireAccommodation("other") }.kind,
        )
    }

    private companion object {
        /** The skipped timers and reception's own decision (Flow_33), as when reception takes over before a deadline. */
        val RECEPTION_TAKES_OVER =
            listOf(
                "Task_ReceptionAssign:COMPLETE:",
                "Gateway_ReceptionDecision:COMPLETE:Flow_32",
                "Gateway_MergeInspection:COMPLETE:Flow_33",
                "Task_SummarizeCharges:START:Flow_35",
            )
        val ROOM_CHECK_WITHDRAWN =
            listOf(
                "Task_CheckRoom:WITHDRAW:",
                "Gateway_MergeInspection:COMPLETE:Flow_15",
                "Task_SummarizeCharges:START:Flow_35",
            )
    }
}
