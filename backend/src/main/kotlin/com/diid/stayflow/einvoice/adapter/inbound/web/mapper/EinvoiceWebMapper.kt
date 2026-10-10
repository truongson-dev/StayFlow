package com.diid.stayflow.einvoice.adapter.inbound.web.mapper

import com.diid.stayflow.einvoice.adapter.inbound.web.request.CreateEinvoiceRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.request.Present
import com.diid.stayflow.einvoice.adapter.inbound.web.request.ProviderConfigRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.request.UpdateEinvoiceRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.response.ConnectionTestResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoiceActorResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoiceLineResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoicePageResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoiceResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.EinvoiceSummaryResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.ProviderConfigResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.ProviderTemplateResponse
import com.diid.stayflow.einvoice.application.command.CreateEinvoiceCommand
import com.diid.stayflow.einvoice.application.command.EinvoiceLineCommand
import com.diid.stayflow.einvoice.application.command.FieldUpdate
import com.diid.stayflow.einvoice.application.command.ProviderConfigCommand
import com.diid.stayflow.einvoice.application.command.UpdateEinvoiceCommand
import com.diid.stayflow.einvoice.application.result.ConnectionTestResult
import com.diid.stayflow.einvoice.application.result.EinvoiceLineResult
import com.diid.stayflow.einvoice.application.result.EinvoicePageResult
import com.diid.stayflow.einvoice.application.result.EinvoiceResult
import com.diid.stayflow.einvoice.application.result.EinvoiceSummaryResult
import com.diid.stayflow.einvoice.application.result.ProviderConfigResult

internal fun CreateEinvoiceRequest.command(accommodationId: String) =
    CreateEinvoiceCommand(
        accommodationId,
        bookingId,
        buyerName,
        buyerLegalName,
        buyerTaxCode,
        buyerAddress,
        buyerEmail,
        buyerPhone,
        paymentMethod,
        vatPercent,
        baseAmount,
        lines?.map { EinvoiceLineCommand(it.description, it.unit, it.quantity, it.unitPrice, it.refType, it.refId) },
        note,
        folioId,
    )

internal fun UpdateEinvoiceRequest.command(
    accommodationId: String,
    id: String,
) = UpdateEinvoiceCommand(
    accommodationId,
    id,
    buyerName.update(),
    buyerLegalName.update(),
    buyerTaxCode.update(),
    buyerAddress.update(),
    buyerEmail.update(),
    buyerPhone.update(),
    paymentMethod.update(),
    note.update(),
)

private fun <T> Present<T>?.update() = this?.let { FieldUpdate(it.value) }

internal fun ProviderConfigRequest.command(accommodationId: String) =
    ProviderConfigCommand(accommodationId, endpoint, enabled, taxCode, username, clientId, clientSecret, password)

internal fun EinvoiceLineResult.response() =
    EinvoiceLineResponse(id, lineNo, description, unit, quantity, unitPrice, amount, vatPercent, vatAmount, total, refType, refId)

internal fun EinvoiceResult.response() =
    EinvoiceResponse(
        id,
        code,
        bookingId,
        bookingCode,
        issueMode,
        provider,
        status,
        statusSource,
        buyerName,
        buyerLegalName,
        buyerTaxCode,
        buyerAddress,
        buyerEmail,
        buyerPhone,
        sellerName,
        sellerTaxCode,
        sellerAddress,
        sellerPhone,
        sellerEmail,
        sellerBankAccount,
        sellerBankName,
        serial,
        template,
        paymentMethod,
        baseAmount,
        vatPercent,
        vatAmount,
        total,
        invoiceNo,
        lookupCode,
        lookupUrl,
        issuedAt,
        exportedAt,
        providerRefId,
        providerExternalId,
        providerTransactionId,
        providerOutcomeUnknown,
        previewUrl,
        previewExpiresAt,
        reconcileAttempts,
        nextReconcileAt,
        cancelReason,
        note,
        version,
        createdBy?.let { EinvoiceActorResponse(it.type, it.id) },
        createdAt,
        updatedAt,
        lines.map { it.response() },
        folioId,
    )

internal fun EinvoicePageResult.response() = EinvoicePageResponse(items.map { it.response() }, page, size, hasNext)

internal fun EinvoiceSummaryResult.response() = EinvoiceSummaryResponse(total, byStatus, vatEnabled, vatPercent)

internal fun ProviderConfigResult.response() =
    ProviderConfigResponse(provider, endpoint, enabled, taxCode, username, hasSecret, createdAt, updatedAt)

internal fun ConnectionTestResult.response() =
    ConnectionTestResponse(connected, templates.map { ProviderTemplateResponse(it.serial, it.template, it.name) })
