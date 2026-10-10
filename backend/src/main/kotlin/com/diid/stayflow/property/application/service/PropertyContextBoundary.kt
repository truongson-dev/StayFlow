package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.result.PropertyContextException
import com.diid.stayflow.property.domain.exception.PropertyFailure

/** Domain failures leave Property for another context only as its public [PropertyContextException]. */
internal fun <T> propertyContextOperation(block: () -> T): T =
    try {
        block()
    } catch (failure: PropertyFailure) {
        throw PropertyContextException(failure.code, failure.kind.name, failure.message ?: failure.code, failure.params)
    }
