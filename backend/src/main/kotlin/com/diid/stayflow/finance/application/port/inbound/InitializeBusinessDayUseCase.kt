package com.diid.stayflow.finance.application.port.inbound

/** System lifecycle port: starts tracking when native PMS is enabled, joining the caller's transaction. */
fun interface InitializeBusinessDayUseCase {
    fun execute(accommodationId: String)
}
