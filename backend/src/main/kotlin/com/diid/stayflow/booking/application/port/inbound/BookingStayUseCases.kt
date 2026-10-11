package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.CancelCheckoutCommand
import com.diid.stayflow.booking.application.command.CheckInRoomCommand
import com.diid.stayflow.booking.application.command.CheckOutRoomCommand
import com.diid.stayflow.booking.application.command.CheckoutStepCommand
import com.diid.stayflow.booking.application.command.MoveRoomCommand
import com.diid.stayflow.booking.application.command.RecordCheckoutChargesCommand
import com.diid.stayflow.booking.application.command.ReturnCheckoutKeyCommand
import com.diid.stayflow.booking.application.command.ReverseCheckInCommand
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.query.BookingRoomQuery
import com.diid.stayflow.booking.application.result.BookingDetailResult
import com.diid.stayflow.booking.application.result.CheckInResult
import com.diid.stayflow.booking.application.result.CheckoutResult
import com.diid.stayflow.booking.application.result.EarlyCheckInResult
import com.diid.stayflow.booking.application.result.GuestCheckoutResult

// Stay use cases (contract 03 §3): each resolves the current identity and authorizes it for the accommodation.

fun interface CheckInRoomUseCase {
    fun execute(command: CheckInRoomCommand): CheckInResult
}

/**
 * Several rooms of one booking checked in as one pass: all or none commit together, and the process case they report
 * into takes the pass once. The desk's walk-in commit.
 */
fun interface CheckInRoomsUseCase {
    fun execute(commands: List<CheckInRoomCommand>): CheckInResult
}

/** B40: needs `booking.stay.check_out`; one in-house room leaves while others stay. */
fun interface CheckOutRoomUseCase {
    fun execute(command: CheckOutRoomCommand): BookingDetailResult
}

/** CI-05: needs `booking.stay.reverse_check_in`; an in-house room checked in today by mistake goes back to Due In. */
fun interface ReverseCheckInUseCase {
    fun execute(command: ReverseCheckInCommand): BookingDetailResult
}

/** B39: needs `booking.stay.check_in` (and `booking.booking.update` to re-rate); an in-house room moves to another room. */
fun interface MoveRoomUseCase {
    fun execute(command: MoveRoomCommand): BookingDetailResult
}

fun interface ReadEarlyCheckInUseCase {
    fun execute(query: BookingRoomQuery): EarlyCheckInResult
}

fun interface ReadCheckoutUseCase {
    fun execute(query: BookingQuery): CheckoutResult
}

fun interface InitiateCheckoutUseCase {
    fun execute(command: CheckoutStepCommand): CheckoutResult
}

/** The desk sends every in-house room to inspection; needs `booking.stay.check_out` only. */
fun interface RequestCheckoutInspectionUseCase {
    fun execute(command: CheckoutStepCommand): CheckoutResult
}

/** The desk goes on without inspecting; needs `booking.stay.check_out` only. */
fun interface SkipCheckoutInspectionUseCase {
    fun execute(command: CheckoutStepCommand): CheckoutResult
}

fun interface RecordCheckoutChargesUseCase {
    fun execute(command: RecordCheckoutChargesCommand): CheckoutResult
}

fun interface MarkCheckoutInvoicePrintedUseCase {
    fun execute(command: CheckoutStepCommand): CheckoutResult
}

fun interface ReturnCheckoutKeyUseCase {
    fun execute(command: ReturnCheckoutKeyCommand): CheckoutResult
}

fun interface FinalizeCheckoutUseCase {
    fun execute(command: CheckoutStepCommand): CheckoutResult
}

/** B73: the desk cancels a checkout not finalized yet, or one room's guest checkout request; the guests stay on. */
fun interface CancelCheckoutUseCase {
    fun execute(command: CancelCheckoutCommand): CheckoutResult
}

/** Guest ACCESS JWT only: the guest's own stay (its reservation) asks for checkout, `initiate(GUEST)`. */
fun interface RequestGuestCheckoutUseCase {
    fun execute(): GuestCheckoutResult
}

/** Guest ACCESS JWT only: the checkout already started for the guest's own stay, by the guest or reception; null if none. */
fun interface ReadGuestCheckoutUseCase {
    fun execute(): GuestCheckoutResult?
}
