package com.diid.stayflow.einvoice.adapter.outbound.logging

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceNoticeFailures
import org.slf4j.LoggerFactory

/** One WARN per e-invoice failure notice that could not be prepared, with the invoice id only. */
class LoggingEinvoiceNoticeFailures : EinvoiceNoticeFailures {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun report(invoiceId: String) {
        logger.warn("E-invoice failure notice could not be prepared for invoice {}", invoiceId)
    }
}
