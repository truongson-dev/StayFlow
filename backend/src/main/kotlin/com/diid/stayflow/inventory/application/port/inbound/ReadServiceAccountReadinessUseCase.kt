package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.query.ServiceAccountReadinessQuery
import com.diid.stayflow.inventory.application.result.ServiceAccountReadinessResult

/** Trusted final-account guard; no actor or guest data, no order locks, joins the financial transaction. */
fun interface ReadServiceAccountReadinessUseCase {
    fun execute(query: ServiceAccountReadinessQuery): ServiceAccountReadinessResult
}
