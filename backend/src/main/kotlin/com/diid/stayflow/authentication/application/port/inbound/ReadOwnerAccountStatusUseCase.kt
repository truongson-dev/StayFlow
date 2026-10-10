package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.result.OwnerAccountStatusResult

interface ReadOwnerAccountStatusUseCase {
    fun execute(ownerId: String): OwnerAccountStatusResult
}
