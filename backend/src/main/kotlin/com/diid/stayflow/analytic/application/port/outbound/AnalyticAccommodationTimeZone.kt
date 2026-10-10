package com.diid.stayflow.analytic.application.port.outbound

fun interface AnalyticAccommodationTimeZone {
    fun timeZone(accommodationId: String): String?
}
