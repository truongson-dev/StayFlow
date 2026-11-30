package com.diid.stayflow.billing.application.port.inbound

import com.diid.stayflow.billing.application.command.FinishGroupFoliosCommand
import com.diid.stayflow.billing.application.command.FolioPaymentCommand
import com.diid.stayflow.billing.application.command.MergeBookingFolioCommand
import com.diid.stayflow.billing.application.command.OpenReservationFolioCommand
import com.diid.stayflow.billing.application.command.SettleReservationCommand
import com.diid.stayflow.billing.application.command.SplitBookingFolioCommand
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.query.ReservationFolioQuery
import com.diid.stayflow.billing.application.result.BookingFoliosResult
import com.diid.stayflow.billing.application.result.FolioBalanceResult
import com.diid.stayflow.billing.application.result.PaymentRecordResult
import com.diid.stayflow.billing.application.result.ReservationSettlementCheckResult

/** Internal handoff from reception in the caller's transaction. */
fun interface OpenReservationFolioUseCase {
    fun execute(command: OpenReservationFolioCommand): FolioBalanceResult
}

fun interface ReadReservationFolioUseCase {
    fun execute(query: ReservationFolioQuery): BookingFoliosResult
}

fun interface ReadBookingFoliosUseCase {
    fun execute(query: FolioQuery): BookingFoliosResult
}

/** Cuts a group's one folio into the chosen shape; called once by the first check-in, in its transaction. */
fun interface SplitBookingFolioUseCase {
    fun execute(command: SplitBookingFolioCommand)
}

/** Undoes the cut when the only check-in is reversed. */
fun interface MergeBookingFolioUseCase {
    fun execute(command: MergeBookingFolioCommand)
}

fun interface RecordFolioPaymentUseCase {
    fun execute(command: FolioPaymentCommand): PaymentRecordResult
}

/** Checkout guard; called atomically by the stay lifecycle, not exposed as a public bypass. */
fun interface SettleReservationUseCase {
    fun execute(command: SettleReservationCommand)
}

fun interface CheckReservationSettlementUseCase {
    fun execute(command: SettleReservationCommand): ReservationSettlementCheckResult
}

fun interface FinishReservationFolioUseCase {
    fun execute(command: SettleReservationCommand)
}

fun interface FinishGroupFoliosUseCase {
    fun execute(command: FinishGroupFoliosCommand)
}
