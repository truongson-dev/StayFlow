package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.result.DataImportOperationException
import com.diid.stayflow.dataimport.application.result.DataImportOperationFailureKind
import com.diid.stayflow.dataimport.domain.exception.DataImportFailure

/** Domain failures leave the context only as its public [DataImportOperationException]. */
internal fun <T> dataImportOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: DataImportFailure) {
        throw DataImportOperationException(
            failure.code,
            DataImportOperationFailureKind.valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
