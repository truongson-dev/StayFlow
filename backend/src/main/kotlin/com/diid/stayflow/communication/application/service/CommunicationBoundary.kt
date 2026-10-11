package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.communication.application.result.CommunicationOperationFailureKind
import com.diid.stayflow.communication.domain.exception.CommunicationFailure

class CommunicationBoundary {
    fun <T> execute(block: () -> T): T =
        try {
            block()
        } catch (failure: CommunicationFailure) {
            throw CommunicationOperationException(
                failure.code,
                CommunicationOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            )
        }
}
