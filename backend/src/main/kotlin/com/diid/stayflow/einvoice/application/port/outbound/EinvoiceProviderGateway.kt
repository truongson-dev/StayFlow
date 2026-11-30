package com.diid.stayflow.einvoice.application.port.outbound

import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.ProviderMode
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import java.time.LocalDate

/** Everything a MISA call needs; [endpoint] is the Developer API base URL, [toString] hides the secret. */
class MisaConnection(
    val endpoint: String,
    val mode: ProviderMode,
    val taxCode: String,
    val username: String,
    val secret: ProviderSecret,
) {
    override fun toString() = "MisaConnection(endpoint=$endpoint, mode=$mode)"
}

data class MisaTemplate(
    val serial: String,
    val template: String,
    val name: String,
)

/** WebApp draft by RefID: PublishStatus 0 draft, 1 publishing, 2 failed, 3 published. */
data class MisaDraftStatus(
    val refId: String,
    val publishStatus: Int,
    val transactionId: String?,
    val invoiceNo: String?,
    val invoiceDate: String?,
    val invoiceCode: String?,
    val errorCode: String?,
)

/** Developer API status by TransactionID: StatusCode −1 failed, 0 processing, 1 issued. */
data class MisaStatus(
    val transactionId: String,
    val statusCode: Int,
    val errorCode: String?,
    val invoiceNo: String?,
    val invoiceDate: String?,
)

/**
 * MISA meInvoice (Developer API and WebApp), ported from DiPMS `misa-meinvoice.client.ts`. [invoiceDate] is the
 * business date in the accommodation's time zone. Implementations throw [ProviderGatewayFailure] only.
 */
interface EinvoiceProviderGateway {
    fun templates(
        connection: MisaConnection,
        year: Int,
    ): List<MisaTemplate>

    /** Unpublished view link of the invoice, valid for about five minutes. */
    fun preview(
        connection: MisaConnection,
        invoice: Einvoice,
        invoiceDate: LocalDate,
    ): String

    /** Inserts the WebApp draft under the invoice's RefID; the hotel signs it inside MISA. */
    fun submitDraft(
        connection: MisaConnection,
        invoice: Einvoice,
        invoiceDate: LocalDate,
    )

    fun draftStatus(
        connection: MisaConnection,
        refId: String,
    ): MisaDraftStatus

    fun status(
        connection: MisaConnection,
        transactionId: String,
    ): MisaStatus

    fun publishView(
        connection: MisaConnection,
        transactionId: String,
    ): String?
}

/**
 * [code] is MISA's error code or a `MISA_*` code of the gateway; [ambiguous] is true when MISA may have applied the
 * request anyway (connection failure, timeout, non-2xx response).
 */
class ProviderGatewayFailure(
    val code: String,
    message: String,
    val ambiguous: Boolean,
) : RuntimeException(message)
