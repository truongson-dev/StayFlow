package com.diid.stayflow.booking.application.port.inbound

/**
 * Trusted Inventory coordination inside the caller's write transaction. Acquire before creating an order, then
 * re-read its account facts while the locks remain held through insertion. Never call after locking an order row:
 * checkout acquires the stay first and may inspect the existing orders afterwards.
 */
interface LockStayOperationsUseCase {
    fun booking(
        accommodationId: String,
        bookingId: String,
    )

    fun reservation(
        accommodationId: String,
        reservationId: String,
    )
}
