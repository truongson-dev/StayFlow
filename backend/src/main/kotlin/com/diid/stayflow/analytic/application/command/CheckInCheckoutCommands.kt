package com.diid.stayflow.analytic.application.command

import java.time.Instant

/** A guest declaration the room was checked in from; the times are the server's own stamps, never a client's. */
data class CheckInDeclarationInput(
    val declaredAt: Instant,
    val deskOpenedAt: Instant?,
    val correctedAt: Instant?,
    val members: Int,
)

/**
 * One committed room check-in (BPMN-04). [declarations] are the bound guest declarations, empty when the desk typed the
 * guests; [staffId] is the receptionist; [preArrival] tells a declaration made on an earlier business date;
 * [assignedAtCheckIn] that the room was chosen at the desk rather than before. With [processCaseId], the receptionist's
 * screen walked the check-in in that case and the commit takes its next steps; without it the commit records the whole
 * path as one new case. The first commit of a case opened for an arrival binds it to the declaration groups and bookings it
 * is about. A commit of several rooms is one pass of
 * the case: the room above and the [alongside] rooms; [checkinGroupIds] are the guest declarations that supplied a person
 * of any of them, which a case opened for a declaration code follows.
 */
data class RecordCheckInProcessCommand(
    val accommodationId: String,
    val bookingId: String?,
    val bookingRoomId: String,
    val roomId: String,
    val reservationId: String,
    val source: String,
    val staffId: String?,
    val checkedInAt: Instant,
    val declarations: List<CheckInDeclarationInput>,
    val preArrival: Boolean,
    val assignedAtCheckIn: Boolean,
    val adults: Int,
    val children: Int,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
    val processCaseId: String? = null,
    val checkinGroupIds: List<String> = emptyList(),
    val alongside: List<CheckedInRoomInput> = emptyList(),
)

/** A room checked in by the same commit as the room of [RecordCheckInProcessCommand]. */
data class CheckedInRoomInput(
    val bookingId: String?,
    val bookingRoomId: String,
    val reservationId: String,
    val earlyCheckInSurcharge: Long,
    val credentialExpiresAt: Instant,
)

/** A departing booking room; [inspectionCompleted] tells its inspection task was already completed when the case opened. */
data class CheckoutRoomInput(
    val bookingRoomId: String,
    val roomId: String,
    val inspectionCompleted: Boolean = false,
)

/**
 * A checkout fact of one booking (BPMN-04), drawn on the checkout case of every room in [rooms]. [step] is one of
 * `opened`, `inspection_requested`, `inspection_skipped`, `inspected_before`, `charges_recorded`, `key_returned`, `finalized`,
 * `room_checked_out`, `cancelled`, `room_request_cancelled` and `pms_checked_out`; [actorId] is the receptionist, the
 * guest's reservation, or null for the system. [bookingRooms] is set on the steps that concern the whole booking: how many
 * rooms its checkout covers. The other fields belong to the steps that use them:
 *
 * - `opened`: [trigger] (`guest`, `reception`, `room`); the case then waits for reception's choice
 * - `inspection_requested`: reception sends the room to inspection; answers the open cases, which the inspection task
 *   reports into
 * - `inspection_skipped`: reception goes on without it, also while a sent inspection is open
 * - `charges_recorded`: [lines], [extrasTotal], [lateSurcharge]
 * - `key_returned`: [balance] when the key came back, [keyReturnedAt], [invoicePrintedAt]
 * - `finalized`: [keyReturnedAt], [invoicePrintedAt]
 * - `room_checked_out`: [lines], [extrasTotal], [lateSurcharge]
 */
data class RecordCheckoutProgressCommand(
    val accommodationId: String,
    val bookingId: String?,
    val step: String,
    val rooms: List<CheckoutRoomInput>,
    val actorId: String?,
    val occurredAt: Instant,
    val bookingRooms: Int? = null,
    val trigger: String? = null,
    val balance: Long? = null,
    val invoicePrintedAt: Instant? = null,
    val keyReturnedAt: Instant? = null,
    val lines: Int? = null,
    val extrasTotal: Long? = null,
    val lateSurcharge: Long? = null,
    val reservationId: String? = null,
)

/**
 * A business transition of a checkout inspection task linked to its room's checkout case. [step] is the task step
 * (`claimed`, `completed`, ...); [actorId] is who acted, [staffId] the assignee and [previousStaffId] who held the task
 * before a release or reassignment.
 */
data class RecordCheckoutInspectionProgressCommand(
    val accommodationId: String,
    val caseId: String,
    val step: String,
    val taskId: String,
    val actorId: String?,
    val occurredAt: Instant,
    val staffId: String? = null,
    val previousStaffId: String? = null,
    /** Original server task availability, only for a non-deferred inspection. */
    val taskReadyAt: Instant? = null,
)
