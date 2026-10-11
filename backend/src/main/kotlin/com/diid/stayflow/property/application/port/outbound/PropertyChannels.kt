package com.diid.stayflow.property.application.port.outbound

/** A new hotel's default channels, created in the hotel's creating transaction. */
fun interface PropertyChannels {
    fun provisionDefaults(accommodationId: String)
}
