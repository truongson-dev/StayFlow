package com.diid.stayflow.analytic.domain.model

import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import java.time.Instant
import com.diid.stayflow.analytic.domain.model.CheckInProcess as Bpmn

/**
 * A guest declaration (check-in group) the room was checked in from: when the guest submitted it, when the desk first
 * opened it by its code and first corrected a person in it, and how many people it declared.
 */
data class CheckInDeclaration(
    val declaredAt: Instant,
    val deskOpenedAt: Instant?,
    val correctedAt: Instant?,
    val members: Int,
)

/**
 * The facts of one committed room check-in. [declarations] are the bound guest declarations, empty when the desk typed
 * the guests in; [reservationId] is the new stay, the guest lane's actor; [staffId] is the receptionist; [preArrival]
 * tells a declaration made on an earlier business date.
 */
data class CheckInFacts(
    val bookingId: String?,
    val bookingRoomId: String,
    val roomId: String,
    val reservationId: String,
    val source: String,
    val staffId: String?,
    val checkedInAt: Instant,
    val declarations: List<CheckInDeclaration>,
    val preArrival: Boolean,
    val assignedAtCheckIn: Boolean,
    val adults: Int,
    val children: Int,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
    /** The declaration groups that supplied the people of the commit's rooms. */
    val checkinGroupIds: List<String> = emptyList(),
    /** The other rooms the same commit checked in, which take the same pass of the case. */
    val alongside: List<CheckedInRoom> = emptyList(),
)

/** A room checked in by the same commit as the room of [CheckInFacts]; they take one pass of the case together. */
data class CheckedInRoom(
    val bookingId: String?,
    val bookingRoomId: String,
    val reservationId: String,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
)

/**
 * One case of [CheckInProcess] per booking room, recorded whole when the check-in commits (BPMN-04), so a case is never
 * left running. The case starts when the desk first opened the guest declaration (T0) or, typed at the desk, at the
 * commit; the guest's PWA steps are zero-length markers at T0 carrying when the guest declared. A correction made at the
 * desk takes the invalid branch: matching ends at the first correction, editing runs to the commit.
 */
object CheckInCase {
    /** The companion loop is drawn at most this many times; `member_count` keeps the real count. */
    const val MAX_COMPANION_LOOPS = 20

    /** The attribute that carries when the first guest declaration of a commit was submitted. */
    const val DECLARED_AT = "declared_at"

    fun record(
        facts: CheckInFacts,
        newInstanceId: () -> String,
    ): List<ProcessEventDraft> {
        analyticRequire(
            listOf(facts.bookingRoomId, facts.roomId, facts.reservationId, facts.source).all { it.isNotBlank() } &&
                (facts.bookingId == null || facts.bookingId.isNotBlank()),
            AnalyticFailureKind.INVALID_INPUT,
            "Check-in facts are incomplete",
        )
        val commit = facts.checkedInAt
        val opened =
            facts.declarations
                .mapNotNull { it.deskOpenedAt }
                .minOrNull()
                ?.let { minOf(it, commit) } ?: commit
        val corrected =
            facts.declarations
                .mapNotNull { it.correctedAt }
                .minOrNull()
                ?.let { maxOf(opened, minOf(it, commit)) }
        val base =
            mapOf(
                "booking_id" to facts.bookingId,
                "booking_room_id" to facts.bookingRoomId,
                "room_id" to facts.roomId,
                "source" to facts.source,
            )
        val path = ProcessPath(base, mutableMapOf(), newInstanceId, commit)
        val staff = facts.staffId
        val guest = facts.reservationId
        path.at(opened)
        path.node(Bpmn.START_GUEST_ARRIVES, null, null)
        path.activity(Bpmn.CLASSIFY_GUEST_FLOW, Bpmn.FLOW_START_TO_CLASSIFY, staff)
        path.node(Bpmn.SELF_DECLARE, Bpmn.FLOW_CLASSIFY_TO_SELF_DECLARE, staff, mapOf("group_count" to facts.declarations.size))
        if (facts.declarations.isNotEmpty()) {
            val members = facts.declarations.sumOf { it.members }
            val declared =
                mapOf(
                    "declared_at" to facts.declarations.minOf { it.declaredAt }.toString(),
                    "pre_arrival" to facts.preArrival,
                )
            path.activity(Bpmn.GUEST_ACCESS_PWA, Bpmn.FLOW_SELF_DECLARE_YES, guest, declared)
            path.activity(Bpmn.GUEST_DECLARE_INFO, Bpmn.FLOW_PWA_TO_DECLARE, guest, declared)
            path.node(Bpmn.ADD_GUEST_MERGE, Bpmn.FLOW_DECLARE_TO_ADD_GUEST_MERGE, guest)
            repeat((members - 1).coerceIn(0, MAX_COMPANION_LOOPS)) {
                path.node(Bpmn.ADD_GUEST, Bpmn.FLOW_ADD_GUEST_MERGE_TO_ADD_GUEST, guest)
                path.activity(Bpmn.ADD_GUEST_TO_GROUP, Bpmn.FLOW_ADD_GUEST_YES, guest)
                path.node(Bpmn.ADD_GUEST_MERGE, Bpmn.FLOW_ADD_GUEST_BACK, guest)
            }
            path.node(Bpmn.ADD_GUEST, Bpmn.FLOW_ADD_GUEST_MERGE_TO_ADD_GUEST, guest, mapOf("member_count" to members))
            path.activity(Bpmn.CREATE_CHECK_IN_QR, Bpmn.FLOW_ADD_GUEST_NO, guest)
            path.activity(Bpmn.PRESENT_CHECK_IN_QR, Bpmn.FLOW_CREATE_QR_TO_PRESENT, guest)
            path.activity(Bpmn.SCAN_OR_ENTER_CHECK_IN_QR, Bpmn.FLOW_PRESENT_TO_SCAN, staff)
            path.node(Bpmn.CHECK_IN_QR_JOIN, Bpmn.FLOW_SCAN_TO_JOIN, staff)
        } else {
            path.activity(
                Bpmn.RECEPTIONIST_INPUT_INFO,
                Bpmn.FLOW_SELF_DECLARE_NO,
                staff,
                mapOf("guest_count" to facts.adults + facts.children),
            )
            path.node(Bpmn.CHECK_IN_QR_JOIN, Bpmn.FLOW_RECEPTIONIST_INPUT_TO_JOIN, staff)
        }
        path.start(Bpmn.MATCH_GUEST_INFO, Bpmn.FLOW_JOIN_TO_MATCH, staff)
        if (corrected != null) {
            path.at(corrected)
            path.complete(Bpmn.MATCH_GUEST_INFO, staff)
            path.node(Bpmn.INFO_VALID, Bpmn.FLOW_MATCH_TO_VALID, staff, mapOf("info_valid" to false))
            path.start(Bpmn.EDIT_GUEST_INFO, Bpmn.FLOW_INFO_INVALID, staff)
            path.at(commit)
            path.complete(Bpmn.EDIT_GUEST_INFO, staff)
            path.node(Bpmn.INFO_JOIN, Bpmn.FLOW_EDIT_TO_JOIN, staff)
        } else {
            path.at(commit)
            path.complete(Bpmn.MATCH_GUEST_INFO, staff)
            path.node(Bpmn.INFO_VALID, Bpmn.FLOW_MATCH_TO_VALID, staff, mapOf("info_valid" to true))
            path.node(Bpmn.INFO_JOIN, Bpmn.FLOW_INFO_VALID, staff)
        }
        path.activity(
            Bpmn.CHECK_ROOM_AND_SELECT,
            Bpmn.FLOW_JOIN_TO_CHECK_ROOM,
            staff,
            mapOf("assigned_at_checkin" to facts.assignedAtCheckIn),
        )
        path.activity(
            Bpmn.ASSIGN_GUESTS_TO_ROOM,
            Bpmn.FLOW_CHECK_ROOM_TO_ASSIGN,
            staff,
            mapOf("adults" to facts.adults, "children" to facts.children),
        )
        path.activity(
            Bpmn.APPROVE_CHECK_IN,
            Bpmn.FLOW_ASSIGN_TO_APPROVE,
            staff,
            mapOf("early_checkin_surcharge" to facts.earlyCheckInSurcharge, "applied" to (facts.earlyCheckInSurcharge > 0)),
        )
        path.activity(Bpmn.ACTIVATE_IN_HOUSE, Bpmn.FLOW_APPROVE_TO_ACTIVATE, null, mapOf("reservation_id" to facts.reservationId))
        path.activity(
            Bpmn.ISSUE_ACCESS_QR,
            Bpmn.FLOW_ACTIVATE_TO_ISSUE,
            staff,
            mapOf("credential_expires_at" to facts.credentialExpiresAt.toString()),
        )
        path.node(Bpmn.END_GUEST_GRANTED_ACCESS, Bpmn.FLOW_ISSUE_TO_END, null)
        return path.drafts
    }

    /**
     * The steps the commit itself takes in the case a receptionist's screen walked, which the screen has taken to the
     * approval: the approval completes, StayFlow activates the stay and creates the access, and the access QR is handed
     * over. The commit proves the desk finished every step before the approval: when the screen has not, the approval
     * carries them along, through the assignment of the declared guests or the typed ones' input, as the commit's own
     * guests were declared or typed. The screen completes the access QR, naming whether another guest of the group still needs a room. A commit
     * of several rooms is one pass of the case, so the steps name every booking, booking room and stay, the surcharges
     * add up and the access QR expires when the first room's does.
     */
    fun commitSteps(facts: CheckInFacts): List<ProcessStep> {
        val rooms =
            listOf(
                CheckedInRoom(
                    facts.bookingId,
                    facts.bookingRoomId,
                    facts.reservationId,
                    facts.earlyCheckInSurcharge,
                    facts.credentialExpiresAt,
                ),
            ) +
                facts.alongside
        analyticRequire(
            rooms.all { it.bookingRoomId.isNotBlank() && it.reservationId.isNotBlank() },
            AnalyticFailureKind.INVALID_INPUT,
            "Check-in facts are incomplete",
        )
        // Every step names the bookings and rooms: that is what binds an arrival to the people and bookings its first commit was about.
        // The guest declared before the desk opened the code, so the milestones of that declaration carry no time of their own:
        // when the first declaration was submitted travels with the groups it came from.
        val about =
            mapOf(
                ProcessCaseReference.BOOKING_IDS to rooms.mapNotNull { it.bookingId }.distinct(),
                "booking_room_ids" to rooms.map { it.bookingRoomId },
                ProcessCaseReference.CHECKIN_GROUP_IDS to facts.checkinGroupIds,
            ) + (facts.declarations.minOfOrNull { it.declaredAt }?.let { mapOf(DECLARED_AT to it.toString()) } ?: emptyMap())
        val surcharge = rooms.sumOf { it.earlyCheckInSurcharge }
        return listOf(
            ProcessStep(
                Bpmn.APPROVE_CHECK_IN,
                ProcessLifecycle.COMPLETE,
                attributes = about + mapOf("early_checkin_surcharge" to surcharge, "applied" to (surcharge > 0)),
                via = if (facts.declarations.isEmpty()) Bpmn.INPUT_AND_ASSIGN_GUESTS else Bpmn.ASSIGN_GUESTS_TO_ROOM,
            ),
            ProcessStep(Bpmn.ACTIVATE_IN_HOUSE, ProcessLifecycle.START, attributes = about),
            ProcessStep(
                Bpmn.ACTIVATE_IN_HOUSE,
                ProcessLifecycle.COMPLETE,
                attributes = about + mapOf("reservation_ids" to rooms.map { it.reservationId }),
            ),
            ProcessStep(
                Bpmn.ISSUE_ACCESS_QR,
                ProcessLifecycle.START,
                attributes = about + mapOf("credential_expires_at" to rooms.minOf { it.credentialExpiresAt }.toString()),
            ),
        )
    }
}
