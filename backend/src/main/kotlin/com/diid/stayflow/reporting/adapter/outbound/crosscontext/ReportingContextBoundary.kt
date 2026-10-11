package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.reporting.application.result.ReportingOperationException
import com.diid.stayflow.reporting.application.result.ReportingOperationFailureKind

/** Failures of the contexts reporting reads stay outside its public contract. */
internal fun <T> reportingContext(block: () -> T): T =
    try {
        block()
    } catch (failure: ReportingOperationException) {
        throw failure
    } catch (failure: RuntimeException) {
        throw ReportingOperationException(
            "REPORTING_UNAVAILABLE",
            ReportingOperationFailureKind.UNAVAILABLE,
            "Required context is unavailable",
        )
    }

/** Facts ports accept at most this many ids per call. */
internal const val ID_PAGE = 500
