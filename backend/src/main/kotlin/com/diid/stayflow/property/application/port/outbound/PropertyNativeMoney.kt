package com.diid.stayflow.property.application.port.outbound

import com.diid.stayflow.property.domain.model.NativeMoneyFacts

/** Booking, billing and finance facts the PMS mode switch needs (decision T11b); joins the caller's transaction. */
fun interface PropertyNativeMoney {
    fun facts(accommodationId: String): NativeMoneyFacts
}
