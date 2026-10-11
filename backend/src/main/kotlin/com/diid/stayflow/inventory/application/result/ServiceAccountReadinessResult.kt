package com.diid.stayflow.inventory.application.result

data class ServiceAccountReadinessResult(
    val openOrderCodes: List<String>,
    val pendingCashAmount: Long,
)
