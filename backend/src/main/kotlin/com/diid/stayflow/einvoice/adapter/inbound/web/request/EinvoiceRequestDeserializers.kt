package com.diid.stayflow.einvoice.adapter.inbound.web.request

import com.diid.stayflow.einvoice.domain.exception.invalid
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.time.format.DateTimeParseException

/** Strict decoding at the HTTP edge: unknown fields, fractions, overflow and wrong JSON types name their field. */
private class StrictEinvoiceInput(
    private val body: JsonNode,
    allowed: Set<String>,
    private val prefix: String = "",
) {
    constructor(parser: JsonParser, allowed: Set<String>) : this(parser.codec.readTree<JsonNode>(parser), allowed)

    init {
        if (!body.isObject) {
            if (prefix.isEmpty()) invalid("Request body must be an object") else invalidField(prefix.trimEnd('.'), "Must be an object")
        }
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalidField(prefix + it, "Unknown field $it") }
    }

    fun has(name: String) = body.has(name)

    fun text(name: String): String = optionalText(name) ?: invalidField(prefix + name, "$name is required")

    fun optionalText(name: String): String? {
        val node = value(name) ?: return null
        if (!node.isTextual) invalidField(prefix + name, "$name must be a string")
        return node.textValue()
    }

    fun optionalInt(name: String): Int? {
        val node = value(name) ?: return null
        if (!node.isIntegralNumber || !node.canConvertToInt()) invalidField(prefix + name, "$name must be a whole number")
        return node.intValue()
    }

    /** Whole VND only: `1.5`, `"10"` and values beyond 64 bits are rejected. */
    fun optionalLong(name: String): Long? {
        val node = value(name) ?: return null
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalidField(prefix + name, "$name must be a whole number")
        return node.longValue()
    }

    fun long(name: String): Long = optionalLong(name) ?: invalidField(prefix + name, "$name is required")

    fun boolean(name: String): Boolean {
        val node = value(name) ?: invalidField(prefix + name, "$name is required")
        if (!node.isBoolean) invalidField(prefix + name, "$name must be a boolean")
        return node.booleanValue()
    }

    fun optionalInstant(name: String): Instant? {
        val text = optionalText(name) ?: return null
        return try {
            Instant.parse(text)
        } catch (_: DateTimeParseException) {
            invalidField(prefix + name, "$name must be an ISO-8601 instant")
        }
    }

    fun present(name: String): Present<String>? = if (has(name)) Present(optionalText(name)) else null

    fun objects(name: String): List<StrictEinvoiceInput>? {
        val node = value(name) ?: return null
        if (!node.isArray) invalidField(prefix + name, "$name must be an array")
        return node.mapIndexed { index, item -> StrictEinvoiceInput(item, LINE_FIELDS, "$prefix$name[$index].") }
    }

    private fun value(name: String) = body[name]?.takeUnless(JsonNode::isNull)

    companion object {
        val LINE_FIELDS = setOf("description", "unit", "quantity", "unitPrice", "refType", "refId")
    }
}

class CreateEinvoiceRequestDeserializer : JsonDeserializer<CreateEinvoiceRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateEinvoiceRequest {
        val input =
            StrictEinvoiceInput(
                parser,
                setOf(
                    "bookingId",
                    "folioId",
                    "buyerName",
                    "buyerLegalName",
                    "buyerTaxCode",
                    "buyerAddress",
                    "buyerEmail",
                    "buyerPhone",
                    "paymentMethod",
                    "vatPercent",
                    "baseAmount",
                    "lines",
                    "note",
                ),
            )
        return CreateEinvoiceRequest(
            input.optionalText("bookingId"),
            input.optionalText("buyerName"),
            input.optionalText("buyerLegalName"),
            input.optionalText("buyerTaxCode"),
            input.optionalText("buyerAddress"),
            input.optionalText("buyerEmail"),
            input.optionalText("buyerPhone"),
            input.optionalText("paymentMethod"),
            input.optionalInt("vatPercent"),
            input.optionalLong("baseAmount"),
            input.objects("lines")?.map { line ->
                EinvoiceLineRequest(
                    line.text("description"),
                    line.optionalText("unit"),
                    line.optionalInt("quantity"),
                    line.long("unitPrice"),
                    line.optionalText("refType"),
                    line.optionalText("refId"),
                )
            },
            input.optionalText("note"),
            input.optionalText("folioId"),
        )
    }
}

class UpdateEinvoiceRequestDeserializer : JsonDeserializer<UpdateEinvoiceRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateEinvoiceRequest {
        val fields =
            listOf("buyerName", "buyerLegalName", "buyerTaxCode", "buyerAddress", "buyerEmail", "buyerPhone", "paymentMethod", "note")
        val input = StrictEinvoiceInput(parser, fields.toSet())
        return UpdateEinvoiceRequest(
            input.present("buyerName"),
            input.present("buyerLegalName"),
            input.present("buyerTaxCode"),
            input.present("buyerAddress"),
            input.present("buyerEmail"),
            input.present("buyerPhone"),
            input.present("paymentMethod"),
            input.present("note"),
        )
    }
}

class ManualIssueRequestDeserializer : JsonDeserializer<ManualIssueRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ManualIssueRequest {
        val input =
            StrictEinvoiceInput(parser, setOf("serial", "invoiceNo", "lookupCode", "lookupUrl", "providerExternalId", "issuedAt"))
        return ManualIssueRequest(
            input.text("serial"),
            input.text("invoiceNo"),
            input.optionalText("lookupCode"),
            input.optionalText("lookupUrl"),
            input.optionalText("providerExternalId"),
            input.optionalInstant("issuedAt"),
        )
    }
}

class CancelEinvoiceRequestDeserializer : JsonDeserializer<CancelEinvoiceRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CancelEinvoiceRequest = CancelEinvoiceRequest(StrictEinvoiceInput(parser, setOf("reason")).optionalText("reason"))
}

class ProviderConfigRequestDeserializer : JsonDeserializer<ProviderConfigRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ProviderConfigRequest {
        val input =
            StrictEinvoiceInput(
                parser,
                setOf("endpoint", "enabled", "taxCode", "username", "clientId", "clientSecret", "password", "challengeId", "code"),
            )
        return ProviderConfigRequest(
            input.text("endpoint"),
            input.boolean("enabled"),
            input.text("taxCode"),
            input.text("username"),
            input.optionalText("clientId"),
            input.optionalText("clientSecret"),
            input.optionalText("password"),
            input.optionalText("challengeId"),
            input.optionalText("code"),
        )
    }
}

class ProviderVerificationRequestDeserializer : JsonDeserializer<ProviderVerificationRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ProviderVerificationRequest {
        val input = StrictEinvoiceInput(parser, setOf("challengeId", "code"))
        return ProviderVerificationRequest(input.text("challengeId"), input.text("code"))
    }
}
