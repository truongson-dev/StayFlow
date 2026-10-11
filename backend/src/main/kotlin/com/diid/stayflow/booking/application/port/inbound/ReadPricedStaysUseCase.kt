package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.PricedStaysResult

/**
 * System read for property's PMS mode switch (decisions I10, T11b): the stays and bookings StayFlow still prices, which
 * only its native checkout or booking flow ends. No actor; joins the caller's transaction.
 */
fun interface ReadPricedStaysUseCase {
    fun execute(accommodationId: String): PricedStaysResult
}
