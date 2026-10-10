package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind
import com.diid.stayflow.reporting.domain.exception.ReportingFailure

/** Domain failures leave the context only as its public [ReportingOperationException]. */
internal fun <T> reportingOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: ReportingFailure) {
        throw ReportingOperationException(
            failure.code,
            ReportingOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
