package com.diid.stayflow.property.application.port.outbound

data class PropertyPmsStayIdentity(
    val accountId: String,
    val bookingId: String,
    val roomStayId: String,
)

fun interface PropertyPmsStays {
    fun observe(
        accommodationId: String,
        roomId: String,
        occupied: Boolean,
        dirty: Boolean,
        identity: PropertyPmsStayIdentity?,
    ): Boolean
}
