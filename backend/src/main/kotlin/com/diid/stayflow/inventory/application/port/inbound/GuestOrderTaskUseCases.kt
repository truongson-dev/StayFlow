package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.command.GuestOrderTaskCommand

/**
 * System calls for task, inside its transaction: the housekeeper completed the delivery task, so the guest order is
 * served and charged to the folio. A task without an order is left alone; a booking no longer in house is
 * `INVENTORY_ORDER_BOOKING_NOT_IN_HOUSE` and reception cancels the order instead.
 */
fun interface DeliverGuestOrderUseCase {
    fun execute(command: GuestOrderTaskCommand)
}

/** System call for task: the guest cancelled the delivery task, so its order is cancelled and its goods return. */
fun interface CancelGuestOrderUseCase {
    fun execute(command: GuestOrderTaskCommand)
}
