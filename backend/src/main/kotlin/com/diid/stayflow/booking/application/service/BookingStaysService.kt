package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.command.CloseBookingStayCommand
import com.diid.stayflow.booking.application.command.ExtendBookingStayCommand
import com.diid.stayflow.booking.application.command.MoveBookingStayCommand
import com.diid.stayflow.booking.application.command.RegisterBookingStayCommand
import com.diid.stayflow.booking.application.command.ReverseBookingStayCommand
import com.diid.stayflow.booking.application.port.inbound.CloseBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ExtendBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.MoveBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterBookingStayUseCase
import com.diid.stayflow.booking.application.port.inbound.ReverseBookingStayUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingStays
import com.diid.stayflow.booking.application.port.outbound.RegisteredStay
import com.diid.stayflow.booking.application.port.outbound.StayCredential
import com.diid.stayflow.booking.domain.model.BookingActorRef
import java.time.Instant

/** Coordinates room stays inside Booking and joins the check-in transaction. */
class BookingStaysService(
    private val register: RegisterBookingStayUseCase,
    private val extend: ExtendBookingStayUseCase,
    private val close: CloseBookingStayUseCase,
    private val move: MoveBookingStayUseCase,
    private val reverse: ReverseBookingStayUseCase,
) : BookingStays {
    override fun register(
        accommodationId: String,
        roomId: String,
        startsAt: Instant,
        expiresAt: Instant,
        reservationId: String,
    ): RegisteredStay =
        bookingStayOperation {
            val result = register.execute(RegisterBookingStayCommand(accommodationId, roomId, startsAt, expiresAt, reservationId))
            val credential = result.guestCredential
            RegisteredStay(
                result.reservation.id,
                StayCredential(credential.accessToken, credential.expiresAt, credential.guestUrl, credential.reservationId),
            )
        }

    override fun extend(
        accommodationId: String,
        reservationId: String,
        expiresAt: Instant,
    ) {
        bookingStayOperation { extend.execute(ExtendBookingStayCommand(accommodationId, reservationId, expiresAt)) }
    }

    override fun close(
        accommodationId: String,
        reservationId: String,
        closedAt: Instant,
    ) {
        bookingStayOperation { close.execute(CloseBookingStayCommand(accommodationId, reservationId, closedAt)) }
    }

    override fun move(
        accommodationId: String,
        reservationId: String,
        roomId: String,
    ) {
        bookingStayOperation { move.execute(MoveBookingStayCommand(accommodationId, reservationId, roomId)) }
    }

    override fun reverse(
        accommodationId: String,
        reservationId: String,
        dirty: Boolean,
        actor: BookingActorRef,
    ): Int =
        bookingStayOperation { reverse.execute(ReverseBookingStayCommand(accommodationId, reservationId, dirty, actor.type, actor.id)) }
}
