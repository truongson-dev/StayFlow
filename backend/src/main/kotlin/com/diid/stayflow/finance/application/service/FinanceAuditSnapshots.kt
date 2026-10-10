package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.Debt

internal fun Debt.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "kind" to kind.name,
        "total" to total,
        "settled" to settled,
        "status" to status.name,
        "dueDate" to dueDate?.toString(),
    )

internal fun CashShift.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "businessDate" to businessDate.toString(),
        "status" to status.name,
        "openingCash" to openingCash,
        "expectedCash" to expectedCash,
        "countedCash" to countedCash,
        "variance" to variance,
    )
