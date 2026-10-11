package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.domain.model.Einvoice

/** Allowlist excludes buyer identity, preview credentials and provider lookup links. */
internal fun Einvoice.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "status" to status.name,
        "serial" to serial,
        "invoiceNo" to invoiceNo,
        "baseAmount" to baseAmount,
        "vatPercent" to vatPercent,
        "vatAmount" to vatAmount,
        "total" to total,
        "paymentMethod" to paymentMethod,
        "outcomeUnknown" to providerState.outcomeUnknown,
    )

internal fun Einvoice.auditLinks(): Map<String, String> = bookingId?.let { mapOf("booking" to it) }.orEmpty()
