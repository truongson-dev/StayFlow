package com.diid.stayflow.property.application.port.outbound

/** Called once for a persisted OCCUPIED -> DIRTY transition, inside the sync transaction. */
fun interface PropertyPmsCheckout {
    fun finalize(
        accommodationId: String,
        roomId: String,
    )
}
