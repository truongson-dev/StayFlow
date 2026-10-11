package com.diid.stayflow.authorization.application.port.outbound

import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext

interface PropertyContextReader {
    fun find(
        accommodationId: String,
        lock: Boolean = false,
    ): AuthorizationPropertyContext?
}
