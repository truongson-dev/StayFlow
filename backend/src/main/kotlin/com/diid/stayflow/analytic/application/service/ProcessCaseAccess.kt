package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.port.outbound.AnalyticActor
import com.diid.stayflow.analytic.application.port.outbound.AnalyticAuthorization
import com.diid.stayflow.analytic.application.port.outbound.AnalyticReservationAccess
import com.diid.stayflow.analytic.domain.exception.AnalyticFailureKind
import com.diid.stayflow.analytic.domain.exception.analyticRequire
import com.diid.stayflow.analytic.domain.model.CheckInProcess
import com.diid.stayflow.analytic.domain.model.CheckoutProcess
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestCase
import com.diid.stayflow.analytic.domain.model.GuestServiceRequestProcess
import com.diid.stayflow.analytic.domain.model.ProcessCaseReferenceType
import com.diid.stayflow.analytic.domain.model.StaffTaskProcess
import java.time.Clock

/**
 * Who may open a case of a process and report its steps from a screen. A step belongs to the lane of the activity it is
 * at: the guest lane to a guest of a valid stay, who opened the case; the process's staff lane to staff or the Owner
 * holding the permission of the process's own work; no other lane to anyone. A screen opens only the cases a human
 * starts; guest requests and staff tasks open where StayFlow creates them, and until their screens exist take no step
 * from one. A guest request's form reports its guest's steps from version 2 on; version 1's cases take none.
 *
 * The rules are strict on purpose. A step of a lane the caller cannot hold (the guest-lane steps of a check-in a
 * receptionist opened, the housekeeping steps of a checkout) is a server fact that the owning context records in-process
 * through the apply use case: the guest's declaration markers come when the case opens, and a housekeeping step follows
 * its task.
 */
class ProcessCaseAccess(
    private val authorization: AnalyticAuthorization,
    private val reservations: AnalyticReservationAccess,
    private val clock: Clock,
) {
    private class Rule(
        val staffPermission: String,
        val openedByScreen: Boolean,
        val guestMayOpen: Boolean,
        /** The lanes whose steps staff report from a screen; every other lane but the guest's is a server fact. */
        val staffLanes: Set<String> = emptySet(),
        /** The subject whose business record has one case at a time, which a screen opening it again takes up. */
        val followedSubject: ProcessCaseReferenceType? = null,
        /**
         * The first version of the process whose screens report steps, null when none does; a process a screen opens
         * takes steps from its first version.
         */
        val stepsFromVersion: Int? = if (openedByScreen) 1 else null,
    )

    /** Whether a case of [processId] about a subject of [type] is the one case that subject has open at a time. */
    fun followsSubject(
        processId: String,
        type: ProcessCaseReferenceType,
    ): Boolean = rule(processId).followedSubject == type

    fun requireOpen(
        actor: AnalyticActor,
        accommodationId: String,
        processId: String,
    ) {
        val rule = rule(processId)
        analyticRequire(rule.openedByScreen, AnalyticFailureKind.INVALID_INPUT, "Process $processId is not opened from a screen")
        if (actor.type == GUEST) {
            analyticRequire(rule.guestMayOpen, AnalyticFailureKind.FORBIDDEN, "A guest cannot open this process")
            requireGuest(actor, accommodationId)
        } else {
            authorization.require(actor, accommodationId, rule.staffPermission)
        }
    }

    /**
     * [lane] is the lane of the element the step is for, null when it has none; [openedBy] is the actor that opened the
     * case, which is of [processVersion].
     */
    fun requireStep(
        actor: AnalyticActor,
        accommodationId: String,
        processId: String,
        processVersion: Int,
        lane: String?,
        openedBy: String?,
    ) {
        val rule = rule(processId)
        analyticRequire(
            rule.stepsFromVersion != null && rule.stepsFromVersion <= processVersion,
            AnalyticFailureKind.INVALID_INPUT,
            "Process $processId takes no steps from a screen",
        )
        analyticRequire(lane != null, AnalyticFailureKind.CONFLICT, "Process element belongs to no lane of process $processId")
        if (lane == GUEST_LANE) {
            requireGuest(actor, accommodationId)
            analyticRequire(
                openedBy == actor.id,
                AnalyticFailureKind.FORBIDDEN,
                "The case was opened by another guest",
                "ANALYTIC_CASE_NOT_YOURS",
            )
        } else {
            analyticRequire(
                lane in rule.staffLanes,
                AnalyticFailureKind.FORBIDDEN,
                "The steps of lane $lane are recorded by StayFlow, not reported by a screen",
                "ANALYTIC_LANE_NOT_YOURS",
            )
            authorization.require(actor, accommodationId, rule.staffPermission)
        }
    }

    private fun requireGuest(
        actor: AnalyticActor,
        accommodationId: String,
    ) = GuestServiceRequestCase.requireGuest(
        actor.type,
        actor.accommodationId,
        accommodationId,
        if (actor.type == GUEST) reservations.expiresAt(actor.id) else null,
        clock.instant(),
    )

    private fun rule(processId: String): Rule {
        val rule = RULES[processId]
        analyticRequire(rule != null, AnalyticFailureKind.INVALID_INPUT, "Process $processId takes no steps from a screen")
        return rule!!
    }

    private companion object {
        const val GUEST = "GUEST"
        const val GUEST_LANE = "Lane_Guest"

        val RULES =
            mapOf(
                CheckInProcess.ID to Rule("booking.stay.check_in", openedByScreen = true, guestMayOpen = false, setOf("Lane_Receptionist")),
                CheckoutProcess.ID to
                    Rule(
                        "booking.stay.check_out",
                        openedByScreen = true,
                        guestMayOpen = true,
                        setOf("Lane_Reception"),
                        ProcessCaseReferenceType.BOOKING_ROOM,
                        stepsFromVersion = CheckoutProcess.STEP_TIMES_VERSION,
                    ),
                GuestServiceRequestProcess.ID to
                    Rule(
                        "task.task.complete",
                        openedByScreen = false,
                        guestMayOpen = false,
                        stepsFromVersion = GuestServiceRequestProcess.WALKED_FROM_VERSION,
                    ),
                StaffTaskProcess.ID to Rule("task.task.complete", openedByScreen = false, guestMayOpen = false),
            )
    }
}
