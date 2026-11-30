package com.diid.stayflow.property.application.port.outbound

fun interface PropertyPmsOccupancy {
    fun record(
        accommodationId: String,
        roomId: String,
    )
}
