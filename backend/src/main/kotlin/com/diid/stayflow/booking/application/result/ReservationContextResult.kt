package com.diid.stayflow.booking.application.result

/** Safe hotel operation metadata, independent of guest identity, billing and property catalog grants. */
data class ReservationContextResult(
    val nativePms: Boolean,
    val timeZone: String,
    /** Room statuses a desk arrival takes: READY, and OCCUPIED too where an external PMS checked the guest in (T11). */
    val arrivalRoomStatuses: List<String>,
    /** Rate plans a desk arrival is sold on; empty where an external PMS keeps the money and the arrival is money-free. */
    val arrivalRatePlans: List<String>,
)
