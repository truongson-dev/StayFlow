package com.diid.stayflow.analytic.application.service

import com.diid.stayflow.analytic.application.result.AnalyticOperationException
import com.diid.stayflow.analytic.application.result.AnalyticOperationFailureKind
import com.diid.stayflow.analytic.domain.exception.AnalyticFailure

class AnalyticBoundary {
    fun <T> execute(block: () -> T): T =
        try {
            block()
        } catch (failure: AnalyticFailure) {
            throw AnalyticOperationException(
                failure.code,
                AnalyticOperationFailureKind.valueOf(failure.kind.name),
                failure.message ?: failure.code,
                failure.params,
            )
        }
}
