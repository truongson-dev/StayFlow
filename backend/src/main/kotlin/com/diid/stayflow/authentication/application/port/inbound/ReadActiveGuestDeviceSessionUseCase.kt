package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.query.ReadActiveGuestDeviceSessionQuery

/** Internal check of a stored device session against its current stay, without a browser credential. */
fun interface ReadActiveGuestDeviceSessionUseCase {
    fun execute(query: ReadActiveGuestDeviceSessionQuery): Boolean
}
