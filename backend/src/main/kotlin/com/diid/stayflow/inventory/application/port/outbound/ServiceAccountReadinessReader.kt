package com.diid.stayflow.inventory.application.port.outbound

import com.diid.stayflow.inventory.application.query.ServiceAccountReadinessQuery
import com.diid.stayflow.inventory.application.result.ServiceAccountReadinessResult

fun interface ServiceAccountReadinessReader {
    fun read(query: ServiceAccountReadinessQuery): ServiceAccountReadinessResult
}
