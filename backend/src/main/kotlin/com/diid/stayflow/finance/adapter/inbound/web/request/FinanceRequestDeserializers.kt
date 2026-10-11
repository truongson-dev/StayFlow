package com.diid.stayflow.finance.adapter.inbound.web.request

import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.exception.invalidField
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** Strict decoding at the HTTP edge: unknown fields, fractions, overflow and wrong JSON types name their field. */
private class StrictFinanceInput(
    parser: JsonParser,
    allowed: Set<String>,
) {
    private val body = parser.codec.readTree<JsonNode>(parser)

    init {
        if (!body.isObject) invalid("Request body must be an object")
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalidField(it, "Unknown field $it") }
    }

    fun has(name: String) = body.has(name)

    fun text(name: String): String = optionalText(name) ?: invalidField(name, "$name is required")

    fun optionalText(name: String): String? {
        val node = body[name]?.takeUnless { it.isNull } ?: return null
        if (!node.isTextual) invalidField(name, "$name must be a string")
        return node.textValue()
    }

    fun long(name: String): Long = optionalLong(name) ?: invalidField(name, "$name is required")

    /** Whole VND only: `1.5`, `"10"` and values beyond 64 bits are rejected. */
    fun optionalLong(name: String): Long? {
        val node = body[name]?.takeUnless { it.isNull } ?: return null
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalidField(name, "$name must be a whole number")
        return node.longValue()
    }

    fun optionalDate(name: String): LocalDate? {
        val text = optionalText(name) ?: return null
        return try {
            LocalDate.parse(text)
        } catch (failure: DateTimeParseException) {
            invalidField(name, "$name must be an ISO date")
        }
    }

    /** `{"500000": 2}`: keys are checked against the note series by the domain. */
    fun optionalCounts(name: String): Map<String, Int>? {
        val node = body[name]?.takeUnless { it.isNull } ?: return null
        if (!node.isObject) invalidField(name, "$name must be an object")
        return node.fieldNames().asSequence().associateWith { key ->
            val count = node[key]
            if (!count.isIntegralNumber || !count.canConvertToInt()) invalidField(name, "Note counts must be whole numbers")
            count.intValue()
        }
    }
}

class OpenCashShiftRequestDeserializer : JsonDeserializer<OpenCashShiftRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): OpenCashShiftRequest {
        val input = StrictFinanceInput(parser, setOf("openingCash", "note"))
        return OpenCashShiftRequest(input.long("openingCash"), input.optionalText("note"))
    }
}

class CloseCashShiftRequestDeserializer : JsonDeserializer<CloseCashShiftRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CloseCashShiftRequest {
        val input = StrictFinanceInput(parser, setOf("closeMethod", "countedDenominations", "handoverNote"))
        return CloseCashShiftRequest(
            input.text("closeMethod"),
            input.optionalCounts("countedDenominations"),
            input.optionalText("handoverNote"),
        )
    }
}

class CreateCashEntryRequestDeserializer : JsonDeserializer<CreateCashEntryRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateCashEntryRequest {
        val input = StrictFinanceInput(parser, setOf("direction", "group", "amount", "method", "note", "taskId"))
        return CreateCashEntryRequest(
            input.text("direction"),
            input.text("group"),
            input.long("amount"),
            input.text("method"),
            input.optionalText("note"),
            input.optionalText("taskId"),
        )
    }
}

class VoidCashEntryRequestDeserializer : JsonDeserializer<VoidCashEntryRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): VoidCashEntryRequest = VoidCashEntryRequest(StrictFinanceInput(parser, setOf("reason")).optionalText("reason"))
}

class CreateDebtRequestDeserializer : JsonDeserializer<CreateDebtRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateDebtRequest {
        val input =
            StrictFinanceInput(
                parser,
                setOf("kind", "partyName", "supplierId", "total", "dueDate", "note", "contactName", "contactPhone", "contactEmail"),
            )
        return CreateDebtRequest(
            input.text("kind"),
            input.optionalText("partyName"),
            input.optionalText("supplierId"),
            input.long("total"),
            input.optionalDate("dueDate"),
            input.optionalText("note"),
            input.optionalText("contactName"),
            input.optionalText("contactPhone"),
            input.optionalText("contactEmail"),
        )
    }
}

class UpdateDebtRequestDeserializer : JsonDeserializer<UpdateDebtRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateDebtRequest {
        val input =
            StrictFinanceInput(
                parser,
                setOf("version", "partyName", "total", "dueDate", "note", "contactName", "contactPhone", "contactEmail"),
            )
        return UpdateDebtRequest(
            input.long("version"),
            input.optionalText("partyName"),
            input.optionalLong("total"),
            input.has("dueDate"),
            input.optionalDate("dueDate"),
            input.has("note"),
            input.optionalText("note"),
            input.has("contactName"),
            input.optionalText("contactName"),
            input.has("contactPhone"),
            input.optionalText("contactPhone"),
            input.has("contactEmail"),
            input.optionalText("contactEmail"),
        )
    }
}

class VoidDebtRequestDeserializer : JsonDeserializer<VoidDebtRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): VoidDebtRequest = VoidDebtRequest(StrictFinanceInput(parser, setOf("version")).optionalLong("version"))
}

class SettleDebtRequestDeserializer : JsonDeserializer<SettleDebtRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): SettleDebtRequest {
        val input = StrictFinanceInput(parser, setOf("amount", "method", "reference", "note"))
        return SettleDebtRequest(input.long("amount"), input.text("method"), input.optionalText("reference"), input.optionalText("note"))
    }
}
