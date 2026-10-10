package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.command.ExtendReservationCommand
import com.diid.stayflow.booking.application.command.MoveReservationCommand
import com.diid.stayflow.booking.application.query.ManagedReservationQuery
import com.diid.stayflow.booking.application.query.ManagedReservationsQuery
import com.diid.stayflow.booking.application.result.ManagedReservationResult
import com.diid.stayflow.booking.application.result.ManagedReservationsResult

fun interface ReadManagedReservationUseCase {
    fun execute(query: ManagedReservationQuery): ManagedReservationResult
}

fun interface ListManagedReservationsUseCase {
    fun execute(query: ManagedReservationsQuery): ManagedReservationsResult
}

fun interface ExtendReservationUseCase {
    fun execute(command: ExtendReservationCommand): ManagedReservationResult
}

fun interface MoveReservationUseCase {
    fun execute(command: MoveReservationCommand): ManagedReservationResult
}
