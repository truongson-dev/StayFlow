package com.diid.stayflow.property.application.port.outbound

/** Native PMS activation must start accounting tracking even before the first financial posting. */
fun interface PropertyBusinessDays {
    fun initialize(accommodationId: String)
}
