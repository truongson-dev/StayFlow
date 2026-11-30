package com.diid.stayflow.billing.adapter.inbound.web.request

import com.diid.stayflow.billing.domain.exception.invalid
import com.diid.stayflow.billing.domain.exception.invalidField
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode

/** Strict decoding at the HTTP edge: unknown fields, fractions, overflow and wrong JSON types name their field. */
internal class StrictBillingInput(
    private val body: JsonNode,
    allowed: Set<String>,
) {
    constructor(parser: JsonParser, allowed: Set<String>) : this(parser.codec.readTree<JsonNode>(parser), allowed)

    fun objects(
        name: String,
        allowed: Set<String>,
    ): List<StrictBillingInput> {
        val value = body[name] ?: invalidField(name, "$name is required")
        if (!value.isArray || value.size() > 5_000) invalidField(name, "$name must be a bounded array")
        return value.map { StrictBillingInput(it, allowed) }
    }

    fun strings(name: String): Set<String> {
        val value = body[name] ?: invalidField(name, "$name is required")
        if (!value.isArray || value.size() > 500 || value.any { !it.isTextual || it.textValue().isBlank() }) {
            invalidField(name, "$name must be an array of reservation identifiers")
        }
        val result = value.map { it.textValue() }
        if (result.distinct().size != result.size) invalidField(name, "Duplicate reservation")
        return result.toSet()
    }

    init {
        if (!body.isObject) invalid("Request body must be an object")
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalidField(it, "Unknown field $it") }
    }

    fun text(name: String): String = optionalText(name) ?: invalidField(name, "$name is required")

    fun optionalText(name: String): String? {
        val node = body[name]?.takeUnless { it.isNull } ?: return null
        if (!node.isTextual) invalidField(name, "$name must be a string")
        return node.textValue()
    }

    /** Whole VND only: `1.5`, `"10"` and values beyond 64 bits are rejected. */
    fun long(name: String): Long {
        val node = body[name]?.takeUnless { it.isNull } ?: invalidField(name, "$name is required")
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalidField(name, "$name must be a whole number")
        return node.longValue()
    }
}

class AdjustFolioRequestDeserializer : JsonDeserializer<AdjustFolioRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): AdjustFolioRequest {
        val input = StrictBillingInput(parser, setOf("amount", "reason", "reservationId"))
        return AdjustFolioRequest(input.long("amount"), input.optionalText("reason"), input.optionalText("reservationId"))
    }
}

class RecordPaymentRequestDeserializer : JsonDeserializer<RecordPaymentRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): RecordPaymentRequest {
        val input = StrictBillingInput(parser, setOf("amount", "method", "reference", "note"))
        return RecordPaymentRequest(input.long("amount"), input.text("method"), input.optionalText("reference"), input.optionalText("note"))
    }
}

class TransferToReceivableRequestDeserializer : JsonDeserializer<TransferToReceivableRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): TransferToReceivableRequest {
        val input = StrictBillingInput(parser, setOf("amount", "partyName", "note", "contactName", "contactPhone", "contactEmail"))
        return TransferToReceivableRequest(
            input.long("amount"),
            input.optionalText("partyName"),
            input.optionalText("note"),
            input.optionalText("contactName"),
            input.optionalText("contactPhone"),
            input.optionalText("contactEmail"),
        )
    }
}

class RefundPaymentRequestDeserializer : JsonDeserializer<RefundPaymentRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): RefundPaymentRequest {
        val input = StrictBillingInput(parser, setOf("amount", "method", "reason", "sourcePaymentId"))
        return RefundPaymentRequest(
            input.long("amount"),
            input.text("method"),
            input.optionalText("reason"),
            input.optionalText("sourcePaymentId"),
        )
    }
}
