package com.diid.stayflow.einvoice.adapter.outbound.misa

import com.diid.stayflow.einvoice.domain.model.Einvoice
import java.security.MessageDigest
import java.time.LocalDate
import kotlin.math.abs

/**
 * MISA request bodies of DiPMS `misa-invoice.mapper.ts`. Totals and required fields are already enforced by
 * `EinvoiceRules.requireProviderPayload`; DISCOUNT lines are sent with positive amounts as MISA expects, any other line
 * keeps its sign in both bodies (a negative ADJUSTMENT has a negative unit price). A line not subject to VAT (null
 * rate) is `KCT`: `VATRateName = "KCT"`, WebApp `VATRate = -1`.
 */
internal object MisaPayloads {
    private const val DISCOUNT = "DISCOUNT"
    private const val DEFAULT_PAYMENT = "TM/CK"
    private const val NOT_SUBJECT_NAME = "KCT"
    private const val NOT_SUBJECT_RATE = -1

    /** Developer API invoice (`/invoice/unpublishview`). */
    fun invoice(
        invoice: Einvoice,
        invoiceDate: LocalDate,
    ): Map<String, Any?> {
        val lines = invoice.lines.sortedBy { it.lineNo }
        val discount = discount(invoice)
        val buyer = invoice.buyer
        val hasTaxCode = !buyer.taxCode.isNullOrBlank()
        val legalName = buyer.legalName?.takeIf { it.isNotBlank() }
        return linkedMapOf(
            "RefID" to invoice.providerState.refId,
            "InvSeries" to invoice.serial,
            "InvTemplateNo" to invoice.template,
            "InvDate" to invoiceDate.toString(),
            "CurrencyCode" to "VND",
            "ExchangeRate" to 1,
            "PaymentMethodName" to payment(invoice),
            "IsInvoiceSummary" to false,
            "IsSendEmail" to false,
            "ReceiverName" to buyer.name,
            "ReceiverEmail" to buyer.email.orEmpty(),
            "BuyerLegalName" to (legalName ?: if (hasTaxCode) buyer.name else ""),
            "BuyerTaxCode" to buyer.taxCode.orEmpty(),
            "BuyerAddress" to buyer.address.orEmpty(),
            "BuyerFullName" to if (legalName != null || !hasTaxCode) buyer.name else "",
            "BuyerEmail" to buyer.email.orEmpty(),
            "TotalSaleAmountOC" to invoice.baseAmount,
            "TotalSaleAmount" to invoice.baseAmount,
            "TotalDiscountAmountOC" to discount,
            "TotalDiscountAmount" to discount,
            "TotalAmountWithoutVATOC" to invoice.baseAmount,
            "TotalAmountWithoutVAT" to invoice.baseAmount,
            "TotalVATAmountOC" to invoice.vatAmount,
            "TotalVATAmount" to invoice.vatAmount,
            "TotalAmountOC" to invoice.total,
            "TotalAmount" to invoice.total,
            "OriginalInvoiceDetail" to
                lines.map { line ->
                    val isDiscount = line.refType == DISCOUNT
                    val amount = if (isDiscount) abs(line.amount) else line.amount
                    val vat = if (isDiscount) abs(line.vatAmount) else line.vatAmount
                    linkedMapOf(
                        "ItemType" to if (isDiscount) 3 else 1,
                        "SortOrder" to if (isDiscount) null else line.lineNo,
                        "LineNumber" to line.lineNo,
                        "ItemName" to line.description,
                        "UnitName" to line.unit,
                        "Quantity" to line.quantity,
                        "UnitPrice" to if (isDiscount) abs(line.unitPrice) else line.unitPrice,
                        "AmountOC" to amount,
                        "Amount" to amount,
                        "DiscountRate" to 0,
                        "DiscountAmountOC" to 0,
                        "DiscountAmount" to 0,
                        "AmountWithoutVATOC" to amount,
                        "AmountWithoutVAT" to amount,
                        "VATRateName" to rateName(line.vatPercent),
                        "VATAmountOC" to vat,
                        "VATAmount" to vat,
                    )
                },
            "TaxRateInfo" to
                lines
                    .groupBy { it.vatPercent }
                    .toSortedMap(nullsFirst())
                    .map { (rate, group) ->
                        linkedMapOf(
                            "VATRateName" to rateName(rate),
                            "AmountWithoutVATOC" to group.sumOf { it.amount },
                            "VATAmountOC" to group.sumOf { it.vatAmount },
                        )
                    },
        )
    }

    /** WebApp draft (`insertone`) before the session and template fields are added. */
    fun webDraft(
        invoice: Einvoice,
        invoiceDate: LocalDate,
    ): Map<String, Any?> {
        val refId = invoice.providerState.refId
        val rates = invoice.lines.map { webRate(it.vatPercent) }.distinct()
        val discount = discount(invoice)
        val date = "${invoiceDate}T00:00:00"
        val buyer = invoice.buyer
        return linkedMapOf(
            "RefID" to refId,
            "SourceType" to 0,
            "InvTemplateNo" to invoice.template,
            "InvoiceType" to 1,
            "InvSeries" to invoice.serial,
            "InvDate" to date,
            "InvDateComputer" to date,
            "InvNo" to "",
            "PublishStatus" to 0,
            "AccountObjectTaxCode" to buyer.taxCode.orEmpty(),
            "AccountObjectName" to (buyer.legalName?.takeIf { it.isNotBlank() } ?: buyer.name),
            "AccountObjectAddress" to buyer.address.orEmpty(),
            "ContactName" to buyer.name,
            "ReceiverName" to buyer.name,
            "ReceiverEmail" to buyer.email.orEmpty(),
            "PaymentMethod" to payment(invoice),
            "CurrencyCode" to "VND",
            "ExchangeRate" to 1,
            "ExchangeRateOperation" to 0,
            "IsMoreVATRate" to (rates.size > 1),
            "VATRate" to rates.singleOrNull(),
            "TotalSaleAmountOC" to invoice.baseAmount,
            "TotalDiscountAmountOC" to discount,
            "TotalVATAmountOC" to invoice.vatAmount,
            "TotalAmountOC" to invoice.total,
            "TotalSaleAmount" to invoice.baseAmount,
            "TotalDiscountAmount" to discount,
            "TotalAmountWithoutVAT" to invoice.baseAmount,
            "TotalAmountWithoutVATOC" to invoice.baseAmount,
            "TotalVATAmount" to invoice.vatAmount,
            "TotalAmount" to invoice.total,
            "TotalAmountWithVAT" to invoice.total,
            "TotalAmountWithVATOC" to invoice.total,
            "EInvoiceStatus" to 1,
            "SendInvoiceStatus" to 0,
            "IsInvoiceDeleted" to false,
            "BusinessArea" to 3,
            "TypeDiscount" to if (discount > 0) 1 else 0,
            "EntityState" to 1,
            "InvoiceDetails" to
                invoice.lines.sortedBy { it.lineNo }.map { line ->
                    val isDiscount = line.refType == DISCOUNT
                    val amount = if (isDiscount) abs(line.amount) else line.amount
                    val vat = if (isDiscount) abs(line.vatAmount) else line.vatAmount
                    linkedMapOf(
                        "RefDetailID" to deterministicUuid(refId, line.lineNo),
                        "RefID" to refId,
                        "InventoryItemName" to line.description,
                        "Description" to line.description,
                        "UnitName" to line.unit,
                        "Quantity" to line.quantity,
                        "UnitPrice" to if (isDiscount) abs(line.unitPrice) else line.unitPrice,
                        "AmountOC" to amount,
                        "Amount" to amount,
                        "DiscountRate" to 0,
                        "DiscountAmountOC" to 0,
                        "DiscountAmount" to 0,
                        "VATRate" to webRate(line.vatPercent),
                        "VATAmountOC" to vat,
                        "VATAmount" to vat,
                        "SortOrder" to line.lineNo,
                        "SortOrderView" to line.lineNo,
                        "IsPromotion" to false,
                        "IsTemp" to false,
                        "InventoryItemType" to if (isDiscount) 4 else 2,
                        "AmountAfterTax" to amount + vat,
                        "EntityState" to 1,
                    )
                },
        )
    }

    private fun rateName(percent: Int?) = percent?.let { "$it%" } ?: NOT_SUBJECT_NAME

    private fun webRate(percent: Int?) = percent ?: NOT_SUBJECT_RATE

    /** Stable line id, so a resubmitted draft keeps its detail ids: sha256(`refId:lineNo`) shaped as a v4 UUID. */
    fun deterministicUuid(
        refId: String,
        lineNo: Int,
    ): String {
        val hex =
            MessageDigest
                .getInstance("SHA-256")
                .digest("$refId:$lineNo".toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
                .take(32)
        return "${hex.substring(0, 8)}-${hex.substring(8, 12)}-4${hex.substring(13, 16)}-a${hex.substring(17, 20)}-${hex.substring(20)}"
    }

    private fun discount(invoice: Einvoice) = invoice.lines.filter { it.refType == DISCOUNT }.sumOf { abs(it.amount) }

    private fun payment(invoice: Einvoice) = invoice.paymentMethod.trim().ifEmpty { DEFAULT_PAYMENT }
}
