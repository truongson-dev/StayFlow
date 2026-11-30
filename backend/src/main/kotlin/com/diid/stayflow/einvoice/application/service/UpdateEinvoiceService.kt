package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.FieldUpdate
import com.diid.stayflow.einvoice.application.command.UpdateEinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.UpdateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceInput
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/** Buyer data, payment method and note only; absent fields keep their value, null clears optional ones. */
class UpdateEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val audit: EinvoiceAudit,
) : UpdateEinvoiceUseCase {
    override fun execute(command: UpdateEinvoiceCommand) =
        einvoiceOperation {
            val buyerName = command.buyerName?.let { EinvoiceInput.required("buyerName", it.value, 160) }
            val legalName = command.buyerLegalName.map { EinvoiceInput.optional("buyerLegalName", it, 160) }
            val taxCode = command.buyerTaxCode.map { EinvoiceInput.taxCode("buyerTaxCode", it) }
            val address = command.buyerAddress.map { EinvoiceInput.optional("buyerAddress", it, 300) }
            val email = command.buyerEmail.map { EinvoiceInput.email("buyerEmail", it) }
            val phone = command.buyerPhone.map { EinvoiceInput.optional("buyerPhone", it, 20) }
            val paymentMethod = command.paymentMethod?.let { EinvoiceInput.required("paymentMethod", it.value, 40) }
            val note = command.note.map { EinvoiceInput.optional("note", it, 1000) }
            if (listOf(
                    command.buyerName,
                    command.buyerLegalName,
                    command.buyerTaxCode,
                    command.buyerAddress,
                    command.buyerEmail,
                    command.buyerPhone,
                    command.paymentMethod,
                    command.note,
                ).all { it == null }
            ) {
                invalidField("body", "At least one field is required")
            }
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_UPDATE, write = true)
                val invoice = ledger.require(scope.id, command.id, lock = true)
                EinvoiceRules.requireEditable(invoice)
                val buyer = invoice.buyer
                val updated =
                    invoices.update(
                        invoice.copy(
                            buyer =
                                buyer.copy(
                                    name = buyerName ?: buyer.name,
                                    legalName = legalName.or(buyer.legalName),
                                    taxCode = taxCode.or(buyer.taxCode),
                                    address = address.or(buyer.address),
                                    email = email.or(buyer.email),
                                    phone = phone.or(buyer.phone),
                                ),
                            paymentMethod = paymentMethod ?: invoice.paymentMethod,
                            note = note.or(invoice.note),
                            updatedAt = scope.now,
                        ),
                    )
                audit.record(
                    EinvoiceAuditEvent(
                        scope.id,
                        "einvoice.updated",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "einvoice",
                        updated.id,
                        updated.updatedAt,
                        before = invoice.auditSnapshot(),
                        after = updated.auditSnapshot(),
                        links = updated.auditLinks(),
                        details =
                            mapOf("buyerChanged" to (invoice.buyer != updated.buyer), "noteChanged" to (invoice.note != updated.note)),
                    ),
                )
                ledger.result(updated)
            }
        }

    private fun FieldUpdate<String>?.map(check: (String?) -> String?): FieldUpdate<String>? = this?.let { FieldUpdate(check(it.value)) }

    private fun FieldUpdate<String>?.or(current: String?): String? = if (this == null) current else value
}
