package com.diid.stayflow.analytic.domain

import com.diid.stayflow.analytic.domain.exception.AnalyticFailure
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.model.CheckInCase
import com.diid.stayflow.analytic.domain.model.CheckInDeclaration
import com.diid.stayflow.analytic.domain.model.CheckInFacts
import com.diid.stayflow.analytic.domain.model.ProcessEventDraft
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class CheckInCaseTest {
    private val commit = Instant.parse("2026-09-25T03:00:00Z")
    private var ids = 0
    private val newId = { "id-${++ids}" }

    private fun facts(
        declarations: List<CheckInDeclaration> = emptyList(),
        adults: Int = 2,
        children: Int = 1,
        surcharge: Long = 0,
    ) = CheckInFacts(
        "booking",
        "booking-room",
        "room",
        "stay",
        "DIRECT",
        "clerk",
        commit,
        declarations,
        false,
        true,
        adults,
        children,
        surcharge,
        commit.plusSeconds(86_400),
    )

    private fun path(drafts: List<ProcessEventDraft>) =
        drafts.map { "${it.elementId}:${it.lifecycle}:${it.incomingFlowIds.joinToString()}" }

    private val tail =
        listOf(
            "Task_CheckRoomAndSelect:START:Flow_InfoJoin_To_CheckRoom",
            "Task_CheckRoomAndSelect:COMPLETE:",
            "Task_AssignGuestsToRoom:START:Flow_CheckRoom_To_AssignGuests",
            "Task_AssignGuestsToRoom:COMPLETE:",
            "Task_ApproveCheckIn:START:Flow_AssignGuests_To_Approve",
            "Task_ApproveCheckIn:COMPLETE:",
            "Task_ActivateInHouseAndCreateAccess:START:Flow_Approve_To_Activate",
            "Task_ActivateInHouseAndCreateAccess:COMPLETE:",
            "Task_IssueAccessQR:START:Flow_Activate_To_IssueAccessQR",
            "Task_IssueAccessQR:COMPLETE:",
            "EndEvent_GuestGrantedAccess:COMPLETE:Flow_IssueAccessQR_To_EndAccess",
        )

    @Test fun `a check-in typed at the desk is one case at the commit through the receptionist's input`() {
        val drafts = CheckInCase.record(facts(), newId)
        assertEquals(
            listOf(
                "StartEvent_GuestArrives:COMPLETE:",
                "Task_ClassifyGuestFlow:START:Flow_Start_To_Classify",
                "Task_ClassifyGuestFlow:COMPLETE:",
                "Gateway_GuestSelfDeclare:COMPLETE:Flow_Classify_To_SelfDeclareGateway",
                "Task_ReceptionistInputInfo:START:Flow_SelfDeclare_No_To_ReceptionistInput",
                "Task_ReceptionistInputInfo:COMPLETE:",
                "Gateway_CheckInQRJoin:COMPLETE:Flow_ReceptionistInput_To_CheckInQRJoin",
                "Task_MatchGuestInfo:START:Flow_CheckInQRJoin_To_MatchInfo",
                "Task_MatchGuestInfo:COMPLETE:",
                "Gateway_InfoValid:COMPLETE:Flow_MatchInfo_To_InfoValid",
                "Gateway_InfoJoin:COMPLETE:Flow_InfoValid_To_InfoJoin",
            ) + tail,
            path(drafts),
        )
        // Q1: the desk-typed path is zero-length: every step takes the commit's own time.
        assertTrue(drafts.all { it.occurredAt == null })
        assertTrue(
            drafts.all {
                it.attributes["booking_id"] == "booking" && it.attributes["booking_room_id"] == "booking-room" &&
                    it.attributes["room_id"] == "room" && it.attributes["source"] == "DIRECT"
            },
        )
        assertEquals(3, drafts.first { it.elementId == "Task_ReceptionistInputInfo" }.attributes["guest_count"])
        assertEquals(0, drafts.single { it.elementId == "Gateway_GuestSelfDeclare" }.attributes["group_count"])
        assertEquals(true, drafts.single { it.elementId == "Gateway_InfoValid" }.attributes["info_valid"])
        assertEquals("stay", drafts.first { it.elementId == "Task_ActivateInHouseAndCreateAccess" }.attributes["reservation_id"])
        assertNull(drafts.first { it.elementId == "Task_ActivateInHouseAndCreateAccess" }.actorId)
        assertEquals(false, drafts.first { it.elementId == "Task_ApproveCheckIn" }.attributes["applied"])
        // START and COMPLETE of one activity share an instance; a re-entered element gets a new one.
        assertEquals(drafts.size - drafts.count { it.lifecycle.name == "START" }, drafts.map { it.elementInstanceId }.toSet().size)
    }

    @Test fun `a PWA declaration starts at the desk's first read, loops once per companion and keeps when the guest declared`() {
        val declared = commit.minusSeconds(86_400)
        val opened = commit.minusSeconds(600)
        val drafts =
            CheckInCase.record(
                facts(listOf(CheckInDeclaration(declared, opened, null, 3)), surcharge = 50_000),
                newId,
            )
        assertEquals(
            listOf(
                "StartEvent_GuestArrives:COMPLETE:",
                "Task_ClassifyGuestFlow:START:Flow_Start_To_Classify",
                "Task_ClassifyGuestFlow:COMPLETE:",
                "Gateway_GuestSelfDeclare:COMPLETE:Flow_Classify_To_SelfDeclareGateway",
                "Task_GuestAccessPWA:START:Flow_SelfDeclare_Yes_To_GuestPWA",
                "Task_GuestAccessPWA:COMPLETE:",
                "Task_GuestDeclareInfo:START:Flow_GuestPWA_To_DeclareInfo",
                "Task_GuestDeclareInfo:COMPLETE:",
                "Gateway_AddGuestMerge:COMPLETE:Flow_DeclareInfo_To_AddGuestMerge",
            ) +
                List(2) {
                    listOf(
                        "Gateway_AddGuest:COMPLETE:Flow_AddGuestMerge_To_AddGuestGateway",
                        "Task_AddGuestToGroup:START:Flow_AddGuest_Yes_To_AddGuestTask",
                        "Task_AddGuestToGroup:COMPLETE:",
                        "Gateway_AddGuestMerge:COMPLETE:Flow_AddGuestTask_Back_To_AddGuestMerge",
                    )
                }.flatten() +
                listOf(
                    "Gateway_AddGuest:COMPLETE:Flow_AddGuestMerge_To_AddGuestGateway",
                    "Task_CreateCheckInQR_Guest:START:Flow_AddGuest_No_To_CreateQRGuest",
                    "Task_CreateCheckInQR_Guest:COMPLETE:",
                    "Task_PresentCheckInQR:START:Flow_CreateQRGuest_To_PresentQR",
                    "Task_PresentCheckInQR:COMPLETE:",
                    "Task_ScanOrEnterCheckInQR:START:Flow_PresentQR_To_ScanOrEnter",
                    "Task_ScanOrEnterCheckInQR:COMPLETE:",
                    "Gateway_CheckInQRJoin:COMPLETE:Flow_ScanOrEnter_To_CheckInQRJoin",
                    "Task_MatchGuestInfo:START:Flow_CheckInQRJoin_To_MatchInfo",
                    "Task_MatchGuestInfo:COMPLETE:",
                    "Gateway_InfoValid:COMPLETE:Flow_MatchInfo_To_InfoValid",
                    "Gateway_InfoJoin:COMPLETE:Flow_InfoValid_To_InfoJoin",
                ) + tail,
            path(drafts),
        )
        // The guest's lane is zero-length at the desk's first read; matching runs from that read to the commit.
        val match = drafts.indexOfFirst { it.elementId == "Task_MatchGuestInfo" && it.lifecycle.name == "COMPLETE" }
        assertTrue(drafts.take(match).all { it.occurredAt == opened })
        assertTrue(drafts.drop(match).all { it.occurredAt == null })
        val pwa = drafts.first { it.elementId == "Task_GuestAccessPWA" }
        assertEquals("stay", pwa.actorId)
        assertEquals(declared.toString(), pwa.attributes["declared_at"])
        assertEquals(false, pwa.attributes["pre_arrival"])
        assertEquals(3, drafts.last { it.elementId == "Gateway_AddGuest" }.attributes["member_count"])
        assertEquals("clerk", drafts.first { it.elementId == "Task_ScanOrEnterCheckInQR" }.actorId)
        assertEquals(true, drafts.first { it.elementId == "Task_ApproveCheckIn" }.attributes["applied"])
        assertEquals(50_000L, drafts.first { it.elementId == "Task_ApproveCheckIn" }.attributes["early_checkin_surcharge"])
    }

    @Test fun `a declaration corrected at the desk ends matching at the first correction and edits until the commit`() {
        val opened = commit.minusSeconds(900)
        val corrected = commit.minusSeconds(300)
        val drafts =
            CheckInCase.record(
                facts(
                    listOf(
                        CheckInDeclaration(commit.minusSeconds(3600), opened, corrected, 1),
                        CheckInDeclaration(commit.minusSeconds(1800), commit.minusSeconds(600), corrected.plusSeconds(60), 1),
                    ),
                ),
                newId,
            )
        val body = path(drafts).dropWhile { !it.startsWith("Task_MatchGuestInfo:START") }
        assertEquals(
            listOf(
                "Task_MatchGuestInfo:START:Flow_CheckInQRJoin_To_MatchInfo",
                "Task_MatchGuestInfo:COMPLETE:",
                "Gateway_InfoValid:COMPLETE:Flow_MatchInfo_To_InfoValid",
                "Task_EditGuestInfo:START:Flow_InfoInvalid_To_EditInfo",
                "Task_EditGuestInfo:COMPLETE:",
                "Gateway_InfoJoin:COMPLETE:Flow_EditInfo_To_InfoJoin",
            ) + tail,
            body,
        )
        // Two declarations of one person each: the second person is one companion loop; the earliest stamps win.
        assertEquals(1, drafts.count { it.elementId == "Task_AddGuestToGroup" && it.lifecycle.name == "START" })
        assertEquals(2, drafts.single { it.elementId == "Gateway_GuestSelfDeclare" }.attributes["group_count"])
        assertEquals(2, drafts.last { it.elementId == "Gateway_AddGuest" }.attributes["member_count"])
        val at = drafts.associate { "${it.elementId}:${it.lifecycle}" to it.occurredAt }
        assertEquals(opened, at["StartEvent_GuestArrives:COMPLETE"])
        assertEquals(opened, at["Task_MatchGuestInfo:START"])
        assertEquals(corrected, at["Task_MatchGuestInfo:COMPLETE"])
        assertEquals(corrected, at["Task_EditGuestInfo:START"])
        assertNull(at["Task_EditGuestInfo:COMPLETE"])
        assertEquals(false, drafts.single { it.elementId == "Gateway_InfoValid" }.attributes["info_valid"])
    }

    @Test fun `stamps are kept inside the case's window and the companion loop is capped`() {
        // A read stamped after the commit is moved to the commit, and a correction never comes before the read.
        val drafts =
            CheckInCase.record(
                facts(listOf(CheckInDeclaration(commit.minusSeconds(60), commit.plusSeconds(60), commit.minusSeconds(120), 40))),
                newId,
            )
        assertTrue(drafts.all { it.occurredAt == null })
        assertEquals(false, drafts.single { it.elementId == "Gateway_InfoValid" }.attributes["info_valid"])
        assertEquals(
            CheckInCase.MAX_COMPANION_LOOPS,
            drafts.count { it.elementId == "Task_AddGuestToGroup" && it.lifecycle.name == "START" },
        )
        assertEquals(40, drafts.last { it.elementId == "Gateway_AddGuest" }.attributes["member_count"])
        val failure =
            assertThrows(AnalyticFailure::class.java) {
                CheckInCase.record(facts().copy(reservationId = " "), newId)
            }
        assertEquals(AnalyticFailureKind.INVALID_INPUT, failure.kind)
    }
}
