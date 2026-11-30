package com.diid.stayflow.analytic.application

import com.diid.stayflow.analytic.adapter.outbound.bpmn.DomProcessGraphReader
import com.diid.stayflow.analytic.application.command.ApplyProcessStepsCommand
import com.diid.stayflow.analytic.application.command.CheckInDeclarationInput
import com.diid.stayflow.analytic.application.command.CheckedInRoomInput
import com.diid.stayflow.analytic.application.command.OpenProcessCaseCommand
import com.diid.stayflow.analytic.application.command.ProcessStepInput
import com.diid.stayflow.analytic.application.command.RecordCheckInProcessCommand
import com.diid.stayflow.analytic.application.command.RecordProcessStepCommand
import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticCaseSubjects
import com.diid.stayflow.analytic.application.port.outbound.AnalyticSubscription
import com.diid.stayflow.analytic.application.port.outbound.AnalyticUnitOfWork
import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.application.result.ProcessFactOutcome
import com.diid.stayflow.analytic.application.service.AnalyticBoundary
import com.diid.stayflow.analytic.application.service.ApplyProcessStepsService
import com.diid.stayflow.analytic.application.service.OpenProcessCaseService
import com.diid.stayflow.analytic.application.service.ProcessCaseAccess
import com.diid.stayflow.analytic.application.service.ProcessEventRecorder
import com.diid.stayflow.analytic.application.service.ProcessGraphs
import com.diid.stayflow.analytic.application.service.RecordCheckInProcessService
import com.diid.stayflow.analytic.application.service.RecordProcessStepService
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.BpmnProcessDefinition
import com.diid.stayflow.analytic.domain.model.BpmnProcessSummary
import com.diid.stayflow.analytic.domain.model.CheckInProcess
import com.diid.stayflow.analytic.domain.model.ProcessCaseReference
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.analytic.domain.model.ProcessCaseSubject
import com.diid.stayflow.analytic.domain.model.ProcessEvent
import com.diid.stayflow.analytic.domain.model.ProcessLifecycle
import com.diid.stayflow.analytic.domain.port.outbound.BpmnProcessRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseClientStepRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessCaseSubjectRepository
import com.diid.stayflow.analytic.domain.port.outbound.ProcessEventRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

/** Services with in-memory ports on the real seeded check-in model; the transaction is emulated so a rollback is visible. */
class ProcessStepServicesTest {
    private val clock = ProcessEventServicesTest.MutableClock()
    private val events = Events()
    private val claims = Claims()
    private var actor = AnalyticActor("STAFF", "receptionist", "hotel")
    private val denied = mutableSetOf<String>()
    private val required = mutableListOf<String>()
    private val subscribed = mutableListOf<String>()
    private val guestStays = mutableMapOf("guest" to Instant.parse("2026-09-18T00:00:00Z"))

    private val work =
        object : AnalyticUnitOfWork {
            override fun <T> execute(block: () -> T): T {
                val savedEvents = events.rows.toList()
                val savedClaims = claims.keys.toSet()
                try {
                    return block()
                } catch (failure: Throwable) {
                    events.rows.clear()
                    events.rows.addAll(savedEvents)
                    claims.keys.clear()
                    claims.keys.addAll(savedClaims)
                    throw failure
                }
            }
        }
    private val authorization =
        AnalyticAuthorization { who, accommodationId, permission ->
            required += permission
            if (who.id in denied || who.accommodationId != accommodationId) {
                throw AnalyticFailure("ANALYTIC_FORBIDDEN", AnalyticFailureKind.FORBIDDEN, "Forbidden")
            }
        }
    private val subscription =
        object : AnalyticSubscription {
            override fun requireAssigned(accommodationId: String) {
                subscribed += accommodationId
            }

            override fun includes(
                accommodationId: String,
                permission: String,
            ) = true
        }

    /** The version a new check-in case follows; both seeded versions can be read. */
    private var activeCheckIn = 1
    private val definitions =
        object : BpmnProcessRepository {
            override fun activeProcesses(): List<BpmnProcessSummary> = error("Unused")

            override fun activeVersion(processId: String) = if (processId == CheckInProcess.ID) activeCheckIn else null

            override fun definition(
                processId: String,
                version: Int,
            ) = if (processId == CheckInProcess.ID) {
                checkInXml[version]?.let { BpmnProcessDefinition(processId, version, "Check-in", null, it) }
            } else {
                null
            }
        }
    private val recorder = ProcessEventRecorder(events, {}, clock, "stayflow", "0.1")
    private val graphs = ProcessGraphs(definitions, DomProcessGraphReader())
    private val access = ProcessCaseAccess(authorization, { guestStays[it] }, clock)
    private val boundary = AnalyticBoundary()

    /** What booking holds: per accommodation, a subject and the stays it belongs to. */
    private val booked =
        mutableMapOf<Triple<String, ProcessCaseReferenceType, String>, Set<String>>().apply {
            listOf(
                "booking-1",
                "booking-2",
                "booking-3",
            ).forEach { put(Triple("hotel", ProcessCaseReferenceType.BOOKING, it), setOf("guest")) }
        }
    private val subjects =
        AnalyticCaseSubjects { accommodationId, subject, ofStay ->
            booked[Triple(accommodationId, subject.type, subject.id)]?.let { ofStay == null || ofStay in it } == true
        }
    private val caseSubjects =
        object : ProcessCaseSubjectRepository {
            private val open = mutableListOf<ProcessCaseSubject>()

            override fun findOpen(
                accommodationId: String,
                processId: String,
                subjectId: String,
            ) = open.lastOrNull { it.accommodationId == accommodationId && it.processId == processId && it.subjectId == subjectId }

            override fun lockOpening(
                processId: String,
                subjectId: String,
            ) = Unit

            override fun open(subject: ProcessCaseSubject) {
                open += subject
            }

            override fun close(
                processId: String,
                caseId: String,
                at: Instant,
            ) {
                open.removeAll { it.processId == processId && it.caseId == caseId }
            }
        }
    private val open =
        OpenProcessCaseService(
            work,
            { actor },
            access,
            subscription,
            subjects,
            definitions,
            graphs,
            recorder,
            boundary,
            clock,
            caseSubjects,
        )
    private val step = RecordProcessStepService(work, { actor }, access, subscription, events, claims, graphs, recorder, boundary, clock)
    private val apply = ApplyProcessStepsService(work, events, graphs, recorder)
    private val checkIn = RecordCheckInProcessService(work, definitions, apply, recorder)

    /** A fact the case cannot take comes back as a value: nothing is thrown through the transaction of the fact. */
    private fun refusal(block: () -> ProcessFactOutcome): ProcessFactOutcome.Refused {
        val outcome = block()
        assertTrue(outcome is ProcessFactOutcome.Refused, outcome.toString())
        return outcome as ProcessFactOutcome.Refused
    }

    private fun failure(block: () -> Unit): AnalyticOperationException = assertThrows(AnalyticOperationException::class.java, block)

    private fun opened(
        subject: String = "booking-1",
        type: String = "BOOKING",
    ) = open.execute(OpenProcessCaseCommand("hotel", CheckInProcess.ID, type, subject))

    private fun record(
        caseId: String,
        element: String,
        lifecycle: String,
        seq: Long,
        next: String? = null,
        elapsed: Long? = null,
        accommodation: String = "hotel",
    ) = step.execute(RecordProcessStepCommand(accommodation, CheckInProcess.ID, caseId, element, lifecycle, next, seq, elapsed))

    private fun history(caseId: String) = events.rows.filter { it.caseId == caseId }.sortedBy { it.sequence }

    @Test fun `opening a case completes the start event at the opening moment with the subject`() {
        val result = opened()
        assertEquals(1, result.version)
        assertEquals(clock.now, result.openedAt)
        val start = history(result.caseId).single()
        assertEquals(CheckInProcess.START_GUEST_ARRIVES, start.elementId)
        assertEquals(ProcessLifecycle.COMPLETE, start.lifecycle)
        assertEquals(result.openedAt, start.occurredAt)
        assertEquals("receptionist", start.actorId)
        assertEquals("booking-1", start.attributes["booking_id"])
        assertEquals(listOf("booking.stay.check_in"), required)
        assertEquals(listOf("hotel"), subscribed)
    }

    @Test fun `a case is opened only where a screen starts it, by someone allowed and for a known subject`() {
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { open.execute(OpenProcessCaseCommand("hotel", "Process_StaffTask", "BOOKING", "b")) }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { open.execute(OpenProcessCaseCommand("hotel", CheckInProcess.ID, "TABLE", "b")) }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { open.execute(OpenProcessCaseCommand("hotel", CheckInProcess.ID, "BOOKING", " ")) }.kind,
        )
        denied += "receptionist"
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { opened() }.kind)
        actor = AnalyticActor("GUEST", "guest", "hotel")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { opened() }.kind)
        assertTrue(events.rows.isEmpty())
    }

    @Test fun `a step starts the activity, scheduling it first, at the moment the server receives it`() {
        val caseId = opened().caseId
        clock.now = clock.now.plusSeconds(30)
        assertTrue(record(caseId, "Task_ClassifyGuestFlow", "START", 0).applied)
        val started = history(caseId).last()
        assertEquals("Task_ClassifyGuestFlow", started.elementId)
        assertEquals(ProcessLifecycle.START, started.lifecycle)
        assertEquals(clock.now, started.occurredAt)
        assertEquals("receptionist", started.actorId)
        assertEquals(
            listOf(ProcessLifecycle.COMPLETE, ProcessLifecycle.SCHEDULE, ProcessLifecycle.START),
            history(caseId).map { it.lifecycle },
        )
    }

    @Test fun `a number the case already applied records nothing again`() {
        val caseId = opened().caseId
        record(caseId, "Task_ClassifyGuestFlow", "START", 0)
        val count = history(caseId).size
        val replay = record(caseId, "Task_ClassifyGuestFlow", "START", 0)
        assertFalse(replay.applied)
        assertEquals(0L, replay.clientSeq)
        assertEquals(count, history(caseId).size)
        assertTrue(record(caseId, "Task_ClassifyGuestFlow", "COMPLETE", 1, next = "Task_ReceptionistInputInfo").applied)
    }

    @Test fun `a step that does not fit the process records nothing and does not use up its number`() {
        val caseId = opened().caseId
        val before = history(caseId).size
        assertEquals(AnalyticOperationFailureKind.CONFLICT, failure { record(caseId, "Task_ApproveCheckIn", "COMPLETE", 0) }.kind)
        assertEquals(before, history(caseId).size)
        assertTrue(claims.keys.isEmpty())
        assertTrue(record(caseId, "Task_ClassifyGuestFlow", "START", 0).applied)
    }

    @Test fun `the client elapsed time places a queued step, never before the last event nor after now`() {
        val caseId = opened().caseId
        clock.now = clock.now.plusSeconds(100)
        record(caseId, "Task_ClassifyGuestFlow", "START", 0, elapsed = 40_000)
        val opening = history(caseId).first().occurredAt
        assertEquals(opening.plusSeconds(40), history(caseId).last().occurredAt)
        clock.now = clock.now.plusSeconds(100)
        record(caseId, "Task_ClassifyGuestFlow", "COMPLETE", 1, next = "Task_ReceptionistInputInfo", elapsed = 10_000)
        val completed = history(caseId).first { it.lifecycle == ProcessLifecycle.COMPLETE && it.elementId == "Task_ClassifyGuestFlow" }
        assertEquals(opening.plusSeconds(40), completed.occurredAt)
        clock.now = clock.now.plusSeconds(100)
        record(caseId, "Task_ReceptionistInputInfo", "START", 2, elapsed = 10_000_000)
        assertEquals(clock.now, history(caseId).last().occurredAt)
    }

    @Test fun `a step is read against the case, the accommodation, the lane and the plan`() {
        val caseId = opened().caseId
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure { record("missing", "Task_ClassifyGuestFlow", "START", 0) }.kind)
        assertEquals(
            AnalyticOperationFailureKind.NOT_FOUND,
            failure { record(caseId, "Task_ClassifyGuestFlow", "START", 0, accommodation = "other") }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.FORBIDDEN,
            failure { record(caseId, "Task_GuestAccessPWA", "START", 0) }.kind,
        )
        denied += "receptionist"
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { record(caseId, "Task_ClassifyGuestFlow", "START", 0) }.kind)
        assertEquals(1, history(caseId).size)
    }

    @Test fun `a guest reports the steps of the guest lane only of a case they opened, within a valid stay`() {
        val caseId = opened().caseId
        actor = AnalyticActor("GUEST", "guest", "hotel")
        assertEquals("ANALYTIC_CASE_NOT_YOURS", failure { record(caseId, "Task_GuestAccessPWA", "START", 0) }.code)
        guestStays["guest"] = Instant.parse("2026-09-16T00:00:00Z")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { record(caseId, "Task_GuestAccessPWA", "START", 0) }.kind)
        actor = AnalyticActor("GUEST", "guest", "other")
        assertEquals(AnalyticOperationFailureKind.FORBIDDEN, failure { record(caseId, "Task_GuestAccessPWA", "START", 0) }.kind)
    }

    @Test fun `a malformed step is refused`() {
        val caseId = opened().caseId
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure { record(caseId, "Task_ClassifyGuestFlow", "STARTED", 0) }.kind)
        assertEquals(AnalyticOperationFailureKind.INVALID_INPUT, failure { record(caseId, "Task_ClassifyGuestFlow", "START", -1) }.kind)
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure {
                step.execute(
                    RecordProcessStepCommand("hotel", CheckInProcess.ID, caseId, "Task_ClassifyGuestFlow", "START", null, null, null),
                )
            }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { record(caseId, "Task_ClassifyGuestFlow", "START", 0, elapsed = -1) }.kind,
        )
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { record(caseId, "Task_ClassifyGuestFlow", "START", 0, next = "Task_ReceptionistInputInfo") }.kind,
        )
    }

    @Test fun `server steps happen at the time of the fact and carry one token across several activities`() {
        val caseId = opened().caseId
        val at = clock.now.plusSeconds(10)
        clock.now = clock.now.plusSeconds(60)
        apply.execute(
            ApplyProcessStepsCommand(
                "hotel",
                CheckInProcess.ID,
                caseId,
                subjects("booking-1"),
                "receptionist",
                at,
                listOf(
                    ProcessStepInput("Task_ClassifyGuestFlow", "START", null, mapOf("booking_room_id" to "room-1")),
                    ProcessStepInput("Task_ClassifyGuestFlow", "COMPLETE", "Task_ReceptionistInputInfo", emptyMap()),
                ),
            ),
        )
        val recorded = history(caseId).drop(1)
        val opened = history(caseId).first().occurredAt
        assertTrue(recorded.all { !it.occurredAt.isBefore(opened) && !it.occurredAt.isAfter(at) })
        assertEquals(setOf(at), recorded.filter { it.lifecycle != ProcessLifecycle.SCHEDULE }.map { it.occurredAt }.toSet())
        assertEquals("room-1", recorded.first { it.lifecycle == ProcessLifecycle.START }.attributes["booking_room_id"])
        assertEquals("Task_ReceptionistInputInfo", recorded.last { it.lifecycle == ProcessLifecycle.SCHEDULE }.elementId)
    }

    @Test fun `server steps are refused when empty, for an unknown case, from the future or out of order`() {
        val caseId = opened().caseId
        val start = ProcessStepInput("Task_ClassifyGuestFlow", "START", null, emptyMap())

        fun command(
            steps: List<ProcessStepInput>,
            at: Instant = clock.now,
            id: String = caseId,
            subjects: List<ProcessCaseReference> = subjects("booking-1"),
            accommodation: String = "hotel",
        ) = ApplyProcessStepsCommand(accommodation, CheckInProcess.ID, id, subjects, null, at, steps)
        assertEquals("ANALYTIC_INVALID_INPUT", refusal { apply.execute(command(emptyList())) }.code)
        assertEquals("ANALYTIC_INVALID_INPUT", refusal { apply.execute(command(listOf(start), subjects = emptyList())) }.code)
        assertEquals("ANALYTIC_PROCESS_CASE_NOT_FOUND", refusal { apply.execute(command(listOf(start), id = "missing")) }.code)
        assertEquals("ANALYTIC_EVENT_IN_FUTURE", refusal { apply.execute(command(listOf(start), clock.now.plusSeconds(1))) }.code)
        clock.now = clock.now.plusSeconds(60)
        assertEquals("ANALYTIC_EVENT_OUT_OF_ORDER", refusal { apply.execute(command(listOf(start), clock.now.minusSeconds(120))) }.code)
        assertEquals(1, history(caseId).size)
    }

    @Test fun `server steps touch only a case of their accommodation about their subject, and never record otherwise`() {
        val caseId = opened().caseId
        val start = ProcessStepInput("Task_ClassifyGuestFlow", "START", null, emptyMap())

        fun attempt(
            accommodation: String = "hotel",
            subjects: List<ProcessCaseReference>,
        ) = refusal {
            apply.execute(ApplyProcessStepsCommand(accommodation, CheckInProcess.ID, caseId, subjects, null, clock.now, listOf(start)))
        }
        // Another hotel does not learn the case exists.
        assertEquals("ANALYTIC_PROCESS_CASE_NOT_FOUND", attempt("other-hotel", subjects("booking-1")).code)
        val other = attempt(subjects = subjects("booking-2"))
        assertEquals("ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH", other.code)
        // A booking room is not a booking, whatever the ids say.
        assertEquals(
            "ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH",
            attempt(subjects = listOf(ProcessCaseReference(ProcessCaseReferenceType.BOOKING_ROOM, "booking-1"))).code,
        )
        assertEquals(1, history(caseId).size)
        apply.execute(
            ApplyProcessStepsCommand("hotel", CheckInProcess.ID, caseId, subjects("booking-1", "room-1"), null, clock.now, listOf(start)),
        )
        assertEquals(3, history(caseId).size)
    }

    @Test fun `server steps follow the version the case was opened with and give a machine activity no actor`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        activeCheckIn = 1
        walkToApproval(caseId)
        clock.now = clock.now.plusSeconds(60)
        checkIn.execute(checkedIn(caseId = caseId))
        val recorded = history(caseId)
        assertEquals(setOf(2), recorded.map { it.processVersion }.toSet())
        val machine = recorded.filter { it.elementId == CheckInProcess.ACTIVATE_IN_HOUSE }
        assertEquals(listOf(ProcessLifecycle.START, ProcessLifecycle.COMPLETE), machine.map { it.lifecycle })
        assertEquals(listOf(null, null), machine.map { it.actorId })
        assertEquals("receptionist", recorded.last { it.elementId == CheckInProcess.APPROVE_CHECK_IN }.actorId)
    }

    private fun subjects(
        bookingId: String,
        bookingRoomId: String? = null,
    ) = listOfNotNull(
        ProcessCaseReference(ProcessCaseReferenceType.BOOKING, bookingId),
        bookingRoomId?.let { ProcessCaseReference(ProcessCaseReferenceType.BOOKING_ROOM, it) },
    )

    private var seq = 0L

    private fun work(
        caseId: String,
        element: String,
        next: String? = null,
    ) {
        clock.now = clock.now.plusSeconds(5)
        record(caseId, element, "START", seq++)
        record(caseId, element, "COMPLETE", seq++, next = next)
    }

    /** The receptionist's screen takes a version 2 case from the arrival to the approval, desk-typed. */
    private fun walkToApproval(caseId: String) {
        work(caseId, "Task_ClassifyGuestFlow", "Task_CheckRoomAndSelect")
        work(caseId, "Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
        work(caseId, "Task_InputAndAssignGuests")
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ApproveCheckIn", "START", seq++)
    }

    private fun checkedIn(
        caseId: String?,
        bookingId: String = "booking-1",
        accommodation: String = "hotel",
        room: String = "room-1",
        groups: List<String> = emptyList(),
        alongside: List<CheckedInRoomInput> = emptyList(),
        stay: String = "stay-1",
        declarations: List<CheckInDeclarationInput> = emptyList(),
    ) = RecordCheckInProcessCommand(
        accommodation,
        bookingId,
        room,
        "101",
        stay,
        "DIRECT",
        "receptionist",
        clock.now,
        declarations,
        false,
        true,
        2,
        0,
        150_000L,
        clock.now.plusSeconds(86_400),
        caseId,
        groups,
        alongside,
    )

    @Test fun `a commit in the case of the screen takes the token from the approval to the handed-over access QR`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        walkToApproval(caseId)
        val before = events.rows.size
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId))
        val committed = events.rows.drop(before)
        assertEquals(
            listOf(
                "Task_ApproveCheckIn:COMPLETE",
                "Task_ActivateInHouseAndCreateAccess:START",
                "Task_ActivateInHouseAndCreateAccess:COMPLETE",
                "Task_IssueAccessQR:SCHEDULE",
                "Task_IssueAccessQR:START",
            ),
            committed.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(setOf(caseId), events.rows.map { it.caseId }.toSet())
        assertEquals(setOf(clock.now), committed.map { it.occurredAt }.toSet())
        assertEquals(150_000L, committed.first().attributes["early_checkin_surcharge"])
        assertEquals(
            listOf("stay-1"),
            committed
                .first {
                    it.elementId == CheckInProcess.ACTIVATE_IN_HOUSE &&
                        it.lifecycle == ProcessLifecycle.COMPLETE
                }.attributes["reservation_ids"],
        )
        // The screen then completes the access QR, and the case ends.
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_IssueAccessQR", "COMPLETE", seq++, next = "EndEvent_GuestGrantedAccess")
        assertEquals("EndEvent_GuestGrantedAccess", history(caseId).last().elementId)
    }

    @Test fun `the next room of the same arrival runs on the same case once the token is back at the approval`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        walkToApproval(caseId)
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId))
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_IssueAccessQR", "COMPLETE", seq++, next = "Task_CheckRoomAndSelect")
        for (element in listOf("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")) {
            clock.now = clock.now.plusSeconds(5)
            record(caseId, element, "START", seq++)
            record(caseId, element, "COMPLETE", seq++)
        }
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ApproveCheckIn", "START", seq++)
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId, room = "room-2"))
        assertEquals(setOf(caseId), events.rows.map { it.caseId }.toSet())
        assertEquals(
            listOf(listOf("room-1"), listOf("room-2")),
            history(caseId)
                .filter { it.elementId == CheckInProcess.ISSUE_ACCESS_QR && it.lifecycle == ProcessLifecycle.START }
                .map { it.attributes["booking_room_ids"] },
        )
    }

    private fun arrival() = open.execute(OpenProcessCaseCommand("hotel", CheckInProcess.ID, "ARRIVAL", "hotel")).caseId

    @Test fun `an arrival is opened for its own accommodation only`() {
        assertEquals(
            AnalyticOperationFailureKind.INVALID_INPUT,
            failure { open.execute(OpenProcessCaseCommand("hotel", CheckInProcess.ID, "ARRIVAL", "other-hotel")) }.kind,
        )
        assertEquals("hotel", history(arrival()).single().attributes["arrival_accommodation_id"])
    }

    /** The screen takes the case back to the approval for another room of the same arrival. */
    private fun anotherRoom(caseId: String) {
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_IssueAccessQR", "COMPLETE", seq++, next = "Task_CheckRoomAndSelect")
        for (element in listOf("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")) {
            clock.now = clock.now.plusSeconds(5)
            record(caseId, element, "START", seq++)
            record(caseId, element, "COMPLETE", seq++)
        }
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ApproveCheckIn", "START", seq++)
        clock.now = clock.now.plusSeconds(20)
    }

    @Test fun `the first commit binds an arrival to its booking and the next commit must share it`() {
        activeCheckIn = 2
        val caseId = arrival()
        walkToApproval(caseId)
        val before = events.rows.toList()
        clock.now = clock.now.plusSeconds(20)
        // Another accommodation does not find the arrival.
        assertEquals(
            "ANALYTIC_PROCESS_CASE_NOT_FOUND",
            refusal { checkIn.execute(checkedIn(caseId, bookingId = "booking-9", accommodation = "other-hotel")) }.code,
        )
        assertEquals(before, events.rows.toList())
        checkIn.execute(checkedIn(caseId, bookingId = "booking-9"))
        val bound = history(caseId).drop(before.size)
        assertTrue(
            bound.isNotEmpty() &&
                bound.filter { it.lifecycle != ProcessLifecycle.SCHEDULE }.all {
                    it.attributes["booking_ids"] == listOf("booking-9") && it.attributes["checkin_group_ids"] == emptyList<String>()
                },
        )
        // From then on the arrival is about that booking: another booking is refused, the same one is committed.
        anotherRoom(caseId)
        val rows = events.rows.toList()
        val other = refusal { checkIn.execute(checkedIn(caseId, bookingId = "booking-10", room = "room-2")) }
        assertEquals("ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH", other.code)
        assertEquals(rows, events.rows.toList())
        checkIn.execute(checkedIn(caseId, bookingId = "booking-9", room = "room-2"))
        assertEquals(listOf("room-2"), history(caseId).last().attributes["booking_room_ids"])
    }

    @Test fun `the first commit binds an arrival to the declarations of its people and the next must share one of them`() {
        activeCheckIn = 2
        val caseId = arrival()
        walkToApproval(caseId)
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId, bookingId = "booking-1", groups = listOf("group-1", "group-2")))
        assertEquals(listOf("group-1", "group-2"), history(caseId).last().attributes["checkin_group_ids"])
        anotherRoom(caseId)
        val rows = events.rows.toList()
        // The declarations win over the booking: the same booking without one of them is another arrival.
        listOf(emptyList(), listOf("group-3")).forEach { groups ->
            val refused = refusal { checkIn.execute(checkedIn(caseId, bookingId = "booking-1", room = "room-2", groups = groups)) }
            assertEquals("ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH", refused.code)
        }
        assertEquals(rows, events.rows.toList())
        checkIn.execute(checkedIn(caseId, bookingId = "booking-2", room = "room-9", groups = listOf("group-2", "group-3")))
        assertEquals(setOf(caseId), events.rows.map { it.caseId }.toSet())
    }

    /** One commit of the pass: the arrival's rooms, the first as the commit's own and the rest alongside. */
    private fun together(
        caseId: String,
        vararg rooms: String,
    ) = checkedIn(
        caseId,
        bookingId = "booking-9",
        room = rooms.first(),
        alongside =
            rooms.drop(1).map {
                CheckedInRoomInput("booking-9", it, "stay-$it", 50_000L, clock.now.plusSeconds(86_400L + rooms.indexOf(it)))
            },
    )

    @Test fun `a commit of several rooms is one pass of the case that names every booking room and stay`() {
        activeCheckIn = 2
        val caseId = arrival()
        walkToApproval(caseId)
        val before = events.rows.size
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(together(caseId, "room-1", "room-2", "room-3"))
        val committed = events.rows.drop(before)
        assertEquals(
            listOf(
                "Task_ApproveCheckIn:COMPLETE",
                "Task_ActivateInHouseAndCreateAccess:START",
                "Task_ActivateInHouseAndCreateAccess:COMPLETE",
                "Task_IssueAccessQR:SCHEDULE",
                "Task_IssueAccessQR:START",
            ),
            committed.map { "${it.elementId}:${it.lifecycle}" },
        )
        assertEquals(setOf(caseId), events.rows.map { it.caseId }.toSet())
        committed.filter { it.lifecycle != ProcessLifecycle.SCHEDULE }.forEach {
            assertEquals(listOf("booking-9"), it.attributes["booking_ids"])
            assertEquals(listOf("room-1", "room-2", "room-3"), it.attributes["booking_room_ids"])
        }
        assertEquals(listOf("stay-1", "stay-room-2", "stay-room-3"), committed[2].attributes["reservation_ids"])
        // The three rooms' surcharges are one approval's, and the QR expires when the first room's does.
        assertEquals(150_000L + 50_000L + 50_000L, committed.first().attributes["early_checkin_surcharge"])
        assertEquals(clock.now.plusSeconds(86_400).toString(), committed.last().attributes["credential_expires_at"])
        // The arrival is about the booking now: another booking's pass does not take it.
        clock.now = clock.now.plusSeconds(20)
        assertEquals(
            "ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH",
            refusal { checkIn.execute(checkedIn(caseId, bookingId = "booking-10", room = "room-4")) }.code,
        )
    }

    @Test fun `a case opened for a declaration code is committed by rooms with a person of that declaration only`() {
        activeCheckIn = 2
        val caseId = opened("group-1", "CHECKIN_GROUP").caseId
        assertEquals("group-1", history(caseId).single().attributes["checkin_group_id"])
        walkToApproval(caseId)
        val before = events.rows.toList()
        clock.now = clock.now.plusSeconds(20)
        // A room none of whose guests came from the declaration, or from another declaration, is refused.
        listOf(emptyList(), listOf("group-2")).forEach { groups ->
            val refused = refusal { checkIn.execute(checkedIn(caseId, groups = groups)) }
            assertEquals("ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH", refused.code)
        }
        assertEquals(before, events.rows.toList())
        checkIn.execute(checkedIn(caseId, groups = listOf("group-1", "group-2")))
        assertEquals(CheckInProcess.ISSUE_ACCESS_QR, history(caseId).last().elementId)
    }

    @Test fun `the guest's declaration is passed as milestones at the desk and its time travels with the commit`() {
        activeCheckIn = 2
        val caseId = opened("group-1", "CHECKIN_GROUP").caseId
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ClassifyGuestFlow", "START", seq++)
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ClassifyGuestFlow", "COMPLETE", seq++, next = "Task_ScanOrEnterCheckInQR")
        val passed = history(caseId).dropWhile { it.elementId != "Gateway_GuestSelfDeclare" }
        assertEquals(
            listOf(
                "Gateway_GuestSelfDeclare",
                "Event_GuestAccessedPWA",
                "Event_GuestDeclared",
                "Event_GuestsAdded",
                "Event_GuestCreatedQR",
                "Event_GuestPresentedQR",
                "Gateway_ScanMerge",
                "Task_ScanOrEnterCheckInQR",
            ),
            passed.map { it.elementId },
        )
        // The milestones take no time at the desk: they and the scan's wait begin at the instant the classification ended.
        assertEquals(1, passed.map { it.occurredAt }.toSet().size)
        assertTrue(history(caseId).none { it.attributes.containsKey("declared_at") })
        work(caseId, "Task_ScanOrEnterCheckInQR", "Task_MatchGuestInfo")
        work(caseId, "Task_MatchGuestInfo", "Task_CheckRoomAndSelect")
        work(caseId, "Task_CheckRoomAndSelect", "Task_AssignGuestsToRoom")
        work(caseId, "Task_AssignGuestsToRoom")
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ApproveCheckIn", "START", seq++)
        val earliest = clock.now.minusSeconds(3_600)
        val before = events.rows.size
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(
            checkedIn(
                caseId,
                groups = listOf("group-1"),
                declarations =
                    listOf(
                        CheckInDeclarationInput(earliest, null, null, 2),
                        CheckInDeclarationInput(earliest.plusSeconds(60), null, null, 1),
                    ),
            ),
        )
        val committed = events.rows.drop(before)
        assertEquals(5, committed.size)
        committed.filter { it.lifecycle != ProcessLifecycle.SCHEDULE }.forEach {
            assertEquals(earliest.toString(), it.attributes["declared_at"], it.elementId)
            assertEquals(listOf("group-1"), it.attributes["checkin_group_ids"], it.elementId)
        }
        // No event is recorded with the declaration's past time: they all happen at the commit.
        assertEquals(setOf(clock.now), committed.map { it.occurredAt }.toSet())
    }

    @Test fun `two bookings fed from one declaration code run on the same case`() {
        activeCheckIn = 2
        val caseId = opened("group-1", "CHECKIN_GROUP").caseId
        walkToApproval(caseId)
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId, bookingId = "booking-1", room = "room-1", groups = listOf("group-1")))
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_IssueAccessQR", "COMPLETE", seq++, next = "Task_CheckRoomAndSelect")
        for (element in listOf("Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")) {
            clock.now = clock.now.plusSeconds(5)
            record(caseId, element, "START", seq++)
            record(caseId, element, "COMPLETE", seq++)
        }
        clock.now = clock.now.plusSeconds(5)
        record(caseId, "Task_ApproveCheckIn", "START", seq++)
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId, bookingId = "booking-2", room = "room-9", groups = listOf("group-1")))
        assertEquals(setOf(caseId), events.rows.map { it.caseId }.toSet())
        assertEquals(
            listOf(listOf("booking-1"), listOf("booking-2")),
            history(caseId)
                .filter { it.elementId == CheckInProcess.ISSUE_ACCESS_QR && it.lifecycle == ProcessLifecycle.START }
                .map { it.attributes["booking_ids"] },
        )
    }

    @Test fun `a commit without the case of a screen records one whole new case of version 1 and leaves other cases alone`() {
        activeCheckIn = 2
        val screenCase = opened().caseId
        val before = events.rows.size
        clock.now = clock.now.plusSeconds(20)
        checkIn.execute(checkedIn(caseId = null, bookingId = "booking-9"))
        val added = events.rows.drop(before)
        assertEquals(1, added.map { it.caseId }.toSet().size)
        assertEquals(setOf(1), added.map { it.processVersion }.toSet())
        assertEquals(CheckInProcess.START_GUEST_ARRIVES, added.first().elementId)
        assertEquals(CheckInProcess.END_GUEST_GRANTED_ACCESS, added.last().elementId)
        assertEquals(1, history(screenCase).size)
    }

    @Test fun `a commit in a case of another booking, another hotel or a step too early records nothing and is refused`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        walkToApproval(caseId)
        val before = events.rows.toList()
        clock.now = clock.now.plusSeconds(20)
        val other = refusal { checkIn.execute(checkedIn(caseId, bookingId = "booking-2")) }
        assertEquals("ANALYTIC_PROCESS_CASE_SUBJECT_MISMATCH", other.code)
        assertEquals("ANALYTIC_PROCESS_CASE_NOT_FOUND", refusal { checkIn.execute(checkedIn(caseId, accommodation = "other-hotel")) }.code)
        assertEquals("ANALYTIC_PROCESS_CASE_NOT_FOUND", refusal { checkIn.execute(checkedIn("missing")) }.code)
        val early = opened("booking-3").caseId
        assertEquals("ANALYTIC_CONFLICT", refusal { checkIn.execute(checkedIn(early, bookingId = "booking-3")) }.code)
        assertEquals(before + history(early), events.rows.toList())
    }

    @Test fun `a commit before the approval was started starts it at the moment of the commit`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        work(caseId, "Task_ClassifyGuestFlow", "Task_CheckRoomAndSelect")
        work(caseId, "Task_CheckRoomAndSelect", "Task_InputAndAssignGuests")
        work(caseId, "Task_InputAndAssignGuests")
        val before = events.rows.size
        clock.now = clock.now.plusSeconds(20)
        assertEquals(ProcessFactOutcome.Accepted, checkIn.execute(checkedIn(caseId)))
        val approval = events.rows.drop(before).filter { it.elementId == "Task_ApproveCheckIn" }
        assertEquals(listOf(ProcessLifecycle.START, ProcessLifecycle.COMPLETE), approval.map { it.lifecycle })
        assertEquals(setOf(clock.now), approval.map { it.occurredAt }.toSet())
    }

    @Test fun `a commit in a case that cannot take it is refused as a value and writes nothing`() {
        activeCheckIn = 2
        val caseId = opened().caseId
        // The screen is still at the start: the approval is not a place this case can be at.
        val before = events.rows.toList()
        val claimsBefore = claims.keys.toSet()
        clock.now = clock.now.plusSeconds(20)
        val refused = refusal { checkIn.execute(checkedIn(caseId)) }
        assertEquals(caseId, refused.caseId)
        assertEquals(before, events.rows.toList())
        assertEquals(claimsBefore, claims.keys.toSet())
    }

    private fun accessStep(
        lane: String?,
        process: String = CheckInProcess.ID,
        who: AnalyticActor = actor,
        openedBy: String? = who.id,
        version: Int = 1,
    ) = access.requireStep(who, "hotel", process, version, lane, openedBy)

    private fun denies(
        code: String,
        block: () -> Unit,
    ) = assertEquals(code, assertThrows(AnalyticFailure::class.java, block).code)

    @Test fun `a screen reports only the steps of the lanes its role holds`() {
        accessStep("Lane_Receptionist")
        accessStep("Lane_Reception", "Process_Checkout", version = 2)
        // The housekeeping steps of a checkout follow their task; no screen of staff reports them.
        denies("ANALYTIC_LANE_NOT_YOURS") { accessStep("Lane_Housekeeping", "Process_Checkout", version = 2) }
        denies("ANALYTIC_LANE_NOT_YOURS") { accessStep("Lane_Reception") }
        denies("ANALYTIC_LANE_NOT_YOURS") { accessStep("Lane_Receptionist", "Process_Checkout", version = 2) }
        // The guest lane belongs to the guest who opened the case, not to staff.
        denies("ANALYTIC_GUEST_REQUIRED") { accessStep("Lane_Guest", "Process_Checkout", version = 2) }
        accessStep("Lane_Guest", "Process_Checkout", AnalyticActor("GUEST", "guest", "hotel"), version = 2)
        denies("ANALYTIC_CONFLICT") { accessStep(null) }
    }

    @Test fun `a checkout takes the steps of its screens from version 2 on, the cases of version 1 are drawn whole by StayFlow`() {
        val guest = AnalyticActor("GUEST", "guest", "hotel")
        denies("ANALYTIC_INVALID_INPUT") { accessStep("Lane_Reception", "Process_Checkout") }
        denies("ANALYTIC_INVALID_INPUT") { accessStep("Lane_Guest", "Process_Checkout", guest) }
        accessStep("Lane_Reception", "Process_Checkout", version = 2)
        accessStep("Lane_Guest", "Process_Checkout", guest, version = 2)
    }

    @Test fun `staff tasks take no step from a screen`() {
        denies("ANALYTIC_INVALID_INPUT") { accessStep("Lane_Reception", "Process_StaffTask") }
        denies("ANALYTIC_INVALID_INPUT") { accessStep("Lane_Guest", "Process_StaffTask", AnalyticActor("GUEST", "guest", "hotel")) }
    }

    @Test fun `a guest request takes the steps of its guest from version 2 on`() {
        val guest = AnalyticActor("GUEST", "guest", "hotel")
        // The cases of version 1 are drawn whole by StayFlow, whoever asks.
        denies("ANALYTIC_INVALID_INPUT") { accessStep("Lane_Guest", "Process_GuestServiceRequest", guest) }
        accessStep("Lane_Guest", "Process_GuestServiceRequest", guest, version = 2)
        // Only the guest who opened the case; staff and the other lanes follow the task, never a screen.
        denies("ANALYTIC_CASE_NOT_YOURS") { accessStep("Lane_Guest", "Process_GuestServiceRequest", guest, "another-guest", 2) }
        denies("ANALYTIC_GUEST_REQUIRED") { accessStep("Lane_Guest", "Process_GuestServiceRequest", version = 2) }
        denies("ANALYTIC_LANE_NOT_YOURS") { accessStep("Lane_Housekeeping", "Process_GuestServiceRequest", version = 2) }
        denies("ANALYTIC_LANE_NOT_YOURS") { accessStep("Lane_Reception", "Process_GuestServiceRequest", version = 2) }
        // The guest request is never opened by a screen: it starts where StayFlow shows the form.
        assertEquals(
            AnalyticFailureKind.INVALID_INPUT,
            assertThrows(AnalyticFailure::class.java) { access.requireOpen(guest, "hotel", "Process_GuestServiceRequest") }.kind,
        )
    }

    @Test fun `a case opens only about a booking, booking room or stay of its accommodation`() {
        val rows = events.rows.toList()
        listOf("BOOKING" to "booking-x", "BOOKING_ROOM" to "booking-1", "RESERVATION" to "booking-1").forEach { (type, id) ->
            val refused = failure { opened(id, type) }
            assertEquals(AnalyticOperationFailureKind.NOT_FOUND, refused.kind, "$type $id")
            assertEquals("ANALYTIC_PROCESS_SUBJECT_NOT_FOUND", refused.code)
        }
        // A booking of another accommodation is not found here.
        booked[Triple("other-hotel", ProcessCaseReferenceType.BOOKING, "booking-5")] = setOf("guest")
        assertEquals(AnalyticOperationFailureKind.NOT_FOUND, failure { opened("booking-5") }.kind)
        assertEquals(rows, events.rows.toList())
    }

    private class Claims : ProcessCaseClientStepRepository {
        val keys = mutableSetOf<List<Any>>()

        override fun claim(
            processId: String,
            caseId: String,
            actorId: String,
            clientSeq: Long,
            appliedAt: Instant,
        ) = keys.add(listOf(processId, caseId, actorId, clientSeq))
    }

    private class Events : ProcessEventRepository {
        val rows = mutableListOf<ProcessEvent>()

        override fun lockForRecovery(
            accommodationId: String,
            eventId: String,
        ): ProcessEvent? = error("Unused")

        override fun failedEvents(
            accommodationId: String,
            afterEventId: String?,
            limit: Int,
        ): List<ProcessEvent> = error("Unused")

        override fun lockCase(
            processId: String,
            caseId: String,
        ) = Unit

        override fun caseVersion(
            processId: String,
            caseId: String,
        ) = caseEvents(processId, caseId).firstOrNull()?.processVersion

        override fun caseEvents(
            processId: String,
            caseId: String,
        ) = rows.filter { it.processId == processId && it.caseId == caseId }.sortedBy { it.sequence }

        override fun insert(event: ProcessEvent) {
            rows += event
        }

        override fun lastOfCases(
            processId: String,
            elementId: String,
            lifecycle: ProcessLifecycle,
            since: Instant,
            limit: Int,
        ): List<ProcessEvent> = error("Unused")

        override fun lockDue(
            now: Instant,
            limit: Int,
        ): List<ProcessEvent> = error("Unused")

        override fun lockPending(eventIds: Collection<String>): List<ProcessEvent> = error("Unused")

        override fun nextAttemptAt(): Instant? = error("Unused")

        override fun updateDeliveries(events: Collection<ProcessEvent>) = error("Unused")

        override fun failedCount(): Long = error("Unused")
    }

    private companion object {
        /** The XML the migrations seeded for the versions of the check-in process. */
        val checkInXml: Map<Int, String> =
            mapOf(
                1 to seeded("V0_1_3__allow_guest_qr_ready_notifications.sql", 1),
                2 to seeded("V0_1_32__pms_navigation_run_interruptions.sql", 2),
            )

        fun seeded(
            migration: String,
            version: Int,
        ): String {
            val sql =
                checkNotNull(ProcessStepServicesTest::class.java.getResourceAsStream("/db/migration/$migration"))
                    .readBytes()
                    .toString(Charsets.UTF_8)
            return Regex("'Process_CheckIn', $version, \\\$bpmn\\\$(.*?)\\\$bpmn\\\$", RegexOption.DOT_MATCHES_ALL)
                .find(sql)!!
                .groupValues[1]
        }
    }
}
