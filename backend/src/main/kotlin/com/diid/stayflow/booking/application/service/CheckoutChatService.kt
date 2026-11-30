package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ManageCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutChatUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadCheckoutCommunicationContextUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent
import com.diid.stayflow.booking.application.port.outbound.BookingUnitOfWork
import com.diid.stayflow.booking.application.port.outbound.CheckoutChatChannels
import com.diid.stayflow.booking.application.port.outbound.CheckoutChatStaffDirectory
import com.diid.stayflow.booking.application.result.CheckoutChatResult
import com.diid.stayflow.booking.application.result.CheckoutCommunicationContextResult
import com.diid.stayflow.booking.application.result.CheckoutReceptionistResult
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import com.diid.stayflow.booking.domain.exception.missing
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutConversation
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.diid.stayflow.booking.domain.port.outbound.CheckoutConversations
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.diid.stayflow.booking.domain.port.outbound.ReservationCheckoutIntents
import java.time.Instant
import java.util.UUID

/** A receptionist explicitly receives one stay's checkout conversation, serialized with checkout changes. */
class CheckoutChatService(
    private val work: BookingUnitOfWork,
    private val access: BookingAccess,
    private val bookings: BookingRepository,
    private val conversations: CheckoutConversations,
    private val channels: CheckoutChatChannels,
    private val staff: CheckoutChatStaffDirectory,
    private val audit: BookingAudit,
    private val reservations: ManagedReservationRepository,
    private val intents: ReservationCheckoutIntents,
    private val desk: ManagedReservationDesk,
) : ManageCheckoutChatUseCase,
    ReadCheckoutChatUseCase,
    ReadCheckoutCommunicationContextUseCase {
    override fun readReservation(
        accommodationId: String,
        reservationId: String,
    ): CheckoutChatResult? =
        bookingOperation {
            access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
            work.execute {
                reservations.findStay(accommodationId, reservationId) ?: missing("Managed reservation not found")
                val requestedAt = reservationGeneration(accommodationId, reservationId) ?: return@execute null
                conversations.find(accommodationId, reservationId, requestedAt)?.let(::result)
            }
        }

    override fun claimReservation(
        accommodationId: String,
        reservationId: String,
    ): CheckoutChatResult =
        bookingOperation {
            // A group admitted at an external PMS hotel has a desk checkout too (T11); a priced stay there does not.
            val scope = access.requireDesk(accommodationId, BookingPermission.STAY_CHECK_OUT)
            if (scope.actor?.staff != true) forbidden("Only a staff member can receive checkout chat")
            val receptionist = staff.read(accommodationId, scope.actorId())?.takeIf { it.active } ?: forbidden()
            work.execute {
                val (row, _) = desk.lockedStay(scope, reservationId)
                if (row !is ExternalStay) access.requireFolio(scope)
                row.requireInHouse()
                val requestedAt =
                    reservationGeneration(accommodationId, row.id)
                        ?: conflict("An active checkout request is required", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                if (intents.find(accommodationId, row.id)?.let { !it.active && it.requestedAt == requestedAt } == true) {
                    conflict("An active checkout request is required", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                }
                conversations.find(accommodationId, row.id, requestedAt)?.let { existing ->
                    if (existing.receptionistStaffId !=
                        receptionist.id
                    ) {
                        conflict("Another receptionist received this checkout", "BOOKING_CHECKOUT_CHAT_CLAIMED")
                    }
                    return@execute result(existing)
                }
                val channelId = channels.ensure(UUID.randomUUID().toString(), accommodationId, row.id)
                val conversation = CheckoutConversation(accommodationId, row.id, requestedAt, channelId, receptionist.id)
                conversations.insert(conversation)
                audit.record(
                    BookingAuditEvent(
                        accommodationId,
                        "communication.checkout_claimed",
                        "STAFF",
                        receptionist.id,
                        "channel",
                        channelId,
                        scope.now,
                        links =
                            listOf("reservation" to row.id, "room" to row.roomId) + listOfNotNull(row.bookingId?.let { "booking" to it }),
                        deduplicationKey = "checkout-chat:$channelId",
                    ),
                )
                result(conversation)
            }
        }

    override fun read(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
    ): CheckoutChatResult? =
        bookingOperation {
            access.require(accommodationId, BookingPermission.STAY_CHECK_OUT)
            work.execute {
                val room = room(accommodationId, bookingId, bookingRoomId)
                val requestedAt = generation(room) ?: return@execute null
                conversations.find(accommodationId, room.reservationId ?: return@execute null, requestedAt)?.let(::result)
            }
        }

    override fun claim(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
    ): CheckoutChatResult =
        bookingOperation {
            val scope = access.require(accommodationId, BookingPermission.STAY_CHECK_OUT, write = true)
            if (scope.actor?.staff != true) forbidden("Only a staff member can receive checkout chat")
            val receptionist = staff.read(accommodationId, scope.actorId())?.takeIf { it.active } ?: forbidden()
            work.execute {
                bookings.find(accommodationId, bookingId, lock = true) ?: missing()
                val room = room(accommodationId, bookingId, bookingRoomId)
                val requestedAt = generation(room)
                if (room.status != BookingRoomStatus.IN_HOUSE || requestedAt == null ||
                    bookings.findCheckout(accommodationId, bookingId)?.finalized == true
                ) {
                    conflict("An active checkout request is required", "BOOKING_CHECKOUT_CHAT_NOT_ACTIVE")
                }
                val reservationId = room.reservationId ?: missing()
                val existing = conversations.find(accommodationId, reservationId, requestedAt)
                if (existing != null) {
                    if (existing.receptionistStaffId != receptionist.id) {
                        conflict("Another receptionist received this checkout", "BOOKING_CHECKOUT_CHAT_CLAIMED")
                    }
                    return@execute result(existing)
                }
                val channelId = channels.ensure(UUID.randomUUID().toString(), accommodationId, reservationId)
                val conversation = CheckoutConversation(accommodationId, reservationId, requestedAt, channelId, receptionist.id)
                conversations.insert(conversation)
                audit.record(
                    BookingAuditEvent(
                        accommodationId,
                        "communication.checkout_claimed",
                        "STAFF",
                        receptionist.id,
                        "channel",
                        channelId,
                        scope.now,
                        links = listOfNotNull("booking" to bookingId, "reservation" to reservationId, room.roomId?.let { "room" to it }),
                        deduplicationKey = "checkout-chat:$channelId",
                    ),
                )
                result(conversation)
            }
        }

    override fun execute(
        accommodationId: String,
        reservationId: String,
        requestedAt: Instant,
    ): CheckoutChatResult? = conversations.find(accommodationId, reservationId, requestedAt)?.let(::result)

    override fun execute(
        channelId: String,
        accommodationId: String,
    ): CheckoutCommunicationContextResult? =
        conversations.findChannel(accommodationId, channelId)?.let {
            CheckoutCommunicationContextResult(it.accommodationId, it.reservationId, it.receptionistStaffId, readOnly(it))
        }

    private fun room(
        accommodationId: String,
        bookingId: String,
        bookingRoomId: String,
    ): BookingRoom = bookings.rooms(accommodationId, listOf(bookingId)).singleOrNull { it.id == bookingRoomId } ?: missing()

    private fun reservationGeneration(
        accommodationId: String,
        reservationId: String,
    ): Instant? {
        val intent = intents.find(accommodationId, reservationId)
        val room = bookings.findStayRoom(accommodationId, reservationId)
        val requestedAt = room?.checkoutRequestedAt
        if (intent != null && (requestedAt == null || !requestedAt.isAfter(intent.requestedAt))) {
            return intent.requestedAt.takeIf { intent.cancelledAt == null }
        }
        if (room == null || bookings.findCheckout(accommodationId, room.bookingId) != null) return null
        return requestedAt
    }

    private fun generation(room: BookingRoom): Instant? =
        bookings.findCheckout(room.accommodationId, room.bookingId)?.initiatedAt ?: room.checkoutRequestedAt

    private fun readOnly(conversation: CheckoutConversation): Boolean {
        intents
            .find(conversation.accommodationId, conversation.reservationId)
            ?.takeIf { intent ->
                val requestedAt = bookings.findStayRoom(conversation.accommodationId, conversation.reservationId)?.checkoutRequestedAt
                requestedAt == null || !requestedAt.isAfter(intent.requestedAt)
            }?.let { intent ->
                val stay = reservations.findStay(conversation.accommodationId, conversation.reservationId) ?: return true
                return stay.status != BookingRoomStatus.IN_HOUSE || !intent.active || intent.requestedAt != conversation.requestedAt
            }
        val room = bookings.findStayRoom(conversation.accommodationId, conversation.reservationId) ?: return true
        return room.status != BookingRoomStatus.IN_HOUSE || generation(room) != conversation.requestedAt ||
            bookings.findCheckout(room.accommodationId, room.bookingId)?.finalized == true
    }

    private fun result(conversation: CheckoutConversation): CheckoutChatResult {
        val receptionist = staff.read(conversation.accommodationId, conversation.receptionistStaffId)
        return CheckoutChatResult(
            conversation.channelId,
            CheckoutReceptionistResult(conversation.receptionistStaffId, receptionist?.name ?: "Lễ tân"),
            readOnly(conversation),
        )
    }
}
