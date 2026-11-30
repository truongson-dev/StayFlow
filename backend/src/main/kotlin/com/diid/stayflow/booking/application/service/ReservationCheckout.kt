package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingProcessCapture
import com.diid.stayflow.booking.application.port.outbound.BookingStayCounter
import com.diid.stayflow.booking.application.port.outbound.BookingStayGuests
import com.diid.stayflow.booking.application.port.outbound.CheckoutFact
import com.diid.stayflow.booking.application.port.outbound.CheckoutFactKind
import com.diid.stayflow.booking.application.port.outbound.CheckoutRoomFact
import com.diid.stayflow.booking.application.port.outbound.GuestQrWithdrawals
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutTasks
import com.diid.stayflow.booking.application.port.outbound.ReservationRoomCheckout
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.port.outbound.StayEnd
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationPmsStay
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import com.diid.stayflow.booking.domain.port.outbound.ReservationPmsStayRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Instant

/**
 * Called inside the caller's unit of work, with accommodation -> room -> reservation locked. Every stay end, a finalized
 * checkout ([finalize]) or a Reverse Check In, goes through [closeStay]: the stay's open requests and room inspection
 * close with it ([ReservationStayTasks.close]) and its guest QR hand-over is withdrawn ([GuestQrWithdrawals], CI-08). A
 * stay that moves to another room ([moveOut]) withdraws the hand-over naming the room it left.
 */
class ReservationCheckout(
    private val repository: ReservationRepository,
    private val rooms: ReservationRoomCheckout,
    private val tasks: ReservationCheckoutTasks,
    private val stays: ReservationPmsStayRepository,
    private val guests: BookingStayGuests,
    private val bookings: BookingRepository,
    private val stayTasks: ReservationStayTasks,
    private val guestQr: GuestQrWithdrawals,
    private val process: BookingProcessCapture,
    private val audit: com.diid.stayflow.booking.application.port.outbound.BookingAudit,
    private val intents: ReservationCheckoutIntents,
    private val metrics: BookingStayCounter = BookingStayCounter.NONE,
) {
    fun finish(
        current: Reservation,
        now: Instant,
    ): Reservation {
        scheduleSensitivePurge(current)
        if (current.checkoutFinalizedAt != null) return current
        vacate(current, now)
        return finalize(current, now)
    }

    /** The stay's checkout is finalized now: what still waits on it ends with it ([closeStay]). */
    private fun finalize(
        current: Reservation,
        now: Instant,
    ): Reservation {
        val finalized = repository.save(current.finalizeCheckout(now))
        closeStay(current, StayEnd.CHECKED_OUT)
        if (current.kind.checksInAndOut) metrics.checkedOut()
        return finalized
    }

    /** The one closer of everything tied to a stay that ended ([end]); answers how many open tasks it withdrew. */
    fun closeStay(
        current: Reservation,
        end: StayEnd,
    ): Int =
        stayTasks.close(current.accommodationId, current.id, end).also {
            guestQr.withdraw(current.accommodationId, current.id)
        }

    /** Room move (B39): the guest left [current]'s room for another; it is vacated and the QR hand-over naming it lapses. */
    fun moveOut(
        current: Reservation,
        now: Instant,
    ) {
        vacate(current, now)
        guestQr.withdraw(current.accommodationId, current.id)
    }

    /**
     * The guest left [current]'s room (checkout, room move or a used room's Reverse Check In): the room turns DIRTY with
     * one cleaning task. A cancelled future stay never dirties a room; a historical stay cannot disturb a newer occupant.
     */
    fun vacate(
        current: Reservation,
        now: Instant,
    ) {
        if (current.occupancyAppliedAt == null || repository.hasLaterOccupancy(current)) return
        rooms.markDirty(current.accommodationId, current.roomId)
        val linked = stays.forReservation(current.id).filter { it.roomId == current.roomId }
        if (linked.none { it.cleaningTaskId != null }) {
            val taskId = tasks.create(current.accommodationId, current.roomId)
            linked.forEach { stays.save(it.copy(cleaningTaskId = taskId, updatedAt = now)) }
        }
    }

    fun scheduleSensitivePurge(current: Reservation) {
        val bookerGuestId =
            bookings.findStayRoom(current.accommodationId, current.id)?.let { room ->
                bookings.find(current.accommodationId, room.bookingId)?.bookerGuestId
            }
        guests.scheduleReservationPurge(current.accommodationId, current.id, bookerGuestId)
    }

    /**
     * Q6 (BPMN-04): the property PMS checked the stay out; a checkout case its room still has open is aborted
     * (`pms_checkout`), never opened. A stay without a booking (a group the desk admitted, T11) may have a checkout the
     * desk began: that attempt ends with the stay, and its case is aborted the same way.
     */
    private fun finalizePms(
        current: Reservation,
        now: Instant,
    ) {
        val booked = bookings.findStayRoom(current.accommodationId, current.id)
        val room = booked?.let { CheckoutRoomFact(it.id, it.roomId ?: current.roomId) } ?: CheckoutRoomFact(current.id, current.roomId)
        if (booked == null) {
            intents.find(current.accommodationId, current.id)?.takeIf { it.active }?.let { intents.save(it.endedByPms(now)) }
        }
        process.checkout(
            CheckoutFact(
                current.accommodationId,
                booked?.bookingId,
                CheckoutFactKind.PMS_CHECKED_OUT,
                listOf(room),
                null,
                now,
                reservationId = current.id.takeIf { booked == null },
            ),
        )
        finalize(current, now)
        audit.record(
            com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent(
                current.accommodationId,
                "stay.pms_checked_out",
                "SYSTEM",
                null,
                "reservation",
                current.id,
                now,
                details = mapOf("source" to "pms_observation"),
                links = listOf("room" to current.roomId),
            ),
        )
    }

    /**
     * The PMS reports [stay]'s room dirty. While [stay] is still open (no cleaning task yet) the guest just left: its
     * linked stay and every other stay still open in the room end now, linked or not, so none stays in house after
     * the PMS checked the room out (T11). A later dirty report of the same stay only repeats the identity purge.
     */
    fun finishPmsStay(
        stay: ReservationPmsStay,
        now: Instant,
    ) {
        val linked = listOfNotNull(stay.reservationId)
        val open = if (stay.cleaningTaskId == null) repository.pendingCheckoutsForRoom(stay.roomId, now).map { it.id } else emptyList()
        (linked + open).distinct().forEach { id ->
            val current = repository.find(id, lock = true) ?: return@forEach
            scheduleSensitivePurge(current)
            if (current.checkoutFinalizedAt == null) finalizePms(current, now)
        }
        if (stay.cleaningTaskId == null) {
            val taskId = tasks.create(stay.accommodationId, stay.roomId)
            stays.save(stay.copy(cleaningTaskId = taskId, updatedAt = now))
        }
    }

    fun finishPms(
        accommodationId: String,
        roomId: String,
        now: Instant,
    ) {
        stays.latest(accommodationId, roomId)?.let {
            finishPmsStay(it, now)
            return
        }
        // PMS proves occupancy even when it originated outside our reservation system.
        // Finalize outstanding arrived stays; never close a future booking.
        repository.pendingCheckoutsForRoom(roomId, now).forEach { snapshot ->
            val current = repository.find(snapshot.id, lock = true) ?: return@forEach
            scheduleSensitivePurge(current)
            if (current.checkoutFinalizedAt == null) finalizePms(current, now)
        }
        tasks.create(accommodationId, roomId)
    }
}
