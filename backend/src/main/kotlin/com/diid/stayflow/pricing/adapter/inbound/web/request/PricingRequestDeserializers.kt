package com.diid.stayflow.pricing.adapter.inbound.web.request

import com.diid.stayflow.pricing.application.command.PricingChange
import com.diid.stayflow.pricing.domain.exception.PricingInvalidInputReason
import com.diid.stayflow.pricing.domain.exception.invalid
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** JSON inspection stays at the HTTP decoding edge: unknown fields, wrong types, fractions and overflow are rejected. */
private class StrictPricingInput(
    private val body: JsonNode,
    allowed: Set<String>,
) {
    constructor(parser: JsonParser, allowed: Set<String>) : this(
        parser.codec.readTree<JsonNode>(parser) ?: invalid("Body must be an object"),
        allowed,
    )

    init {
        if (!body.isObject) invalid("Body must be an object")
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalid("Unknown field $it", it) }
    }

    fun has(name: String) = body.has(name)

    fun isEmpty() = body.isEmpty

    /** Present and not null. */
    private fun node(name: String): JsonNode? = body[name]?.takeUnless { it.isNull }

    private fun required(name: String): JsonNode = node(name) ?: invalid("$name is required", name)

    /** A field that may be sent but must not be null (PATCH of a required column). */
    private fun optional(name: String): JsonNode? {
        if (body.has(name) && body[name].isNull) invalid("$name must not be null", name)
        return node(name)
    }

    private fun text(
        name: String,
        node: JsonNode,
    ): String = if (node.isTextual && node.textValue().isNotBlank()) node.textValue() else invalid("$name must be a nonblank string", name)

    private fun long(
        name: String,
        node: JsonNode,
    ): Long = if (node.isIntegralNumber && node.canConvertToLong()) node.longValue() else invalid("$name must be an integer", name)

    private fun int(
        name: String,
        node: JsonNode,
    ): Int = if (node.isIntegralNumber && node.canConvertToInt()) node.intValue() else invalid("$name must be an integer", name)

    private fun bool(
        name: String,
        node: JsonNode,
    ): Boolean = if (node.isBoolean) node.booleanValue() else invalid("$name must be a Boolean", name)

    private fun instant(
        name: String,
        node: JsonNode,
    ): Instant {
        if (!node.isTextual || node.textValue().isBlank()) {
            invalid("$name must be a nonblank string", name, PricingInvalidInputReason.INVALID_DATE_TIME_FORMAT)
        }
        return try {
            Instant.parse(node.textValue())
        } catch (_: DateTimeParseException) {
            invalid("$name must be an ISO-8601 instant", name, PricingInvalidInputReason.INVALID_DATE_TIME_FORMAT)
        }
    }

    private fun date(
        name: String,
        node: JsonNode,
    ): LocalDate =
        try {
            LocalDate.parse(text(name, node))
        } catch (_: DateTimeParseException) {
            invalid("$name must be an ISO-8601 date", name)
        }

    fun text(name: String) = text(name, required(name))

    fun long(name: String) = long(name, required(name))

    fun int(name: String) = int(name, required(name))

    fun instant(name: String): Instant {
        val value =
            node(name) ?: invalid(
                "$name is required",
                name,
                when (name) {
                    "checkIn" -> PricingInvalidInputReason.CHECK_IN_REQUIRED
                    "checkOut" -> PricingInvalidInputReason.CHECK_OUT_REQUIRED
                    else -> null
                },
            )
        return instant(name, value)
    }

    fun date(name: String) = date(name, required(name))

    fun optionalText(name: String) = optional(name)?.let { text(name, it) }

    fun optionalLong(name: String) = optional(name)?.let { long(name, it) }

    fun optionalInt(name: String) = optional(name)?.let { int(name, it) }

    fun optionalBool(name: String) = optional(name)?.let { bool(name, it) }

    fun optionalDate(name: String) = optional(name)?.let { date(name, it) }

    fun nullableText(name: String) = node(name)?.let { text(name, it) }

    /** Like [nullableText], but an empty string also means "none" (a cleared voucher box). */
    fun emptyAsNull(name: String) = node(name)?.takeUnless { it.isTextual && it.textValue().isEmpty() }?.let { text(name, it) }

    fun nullableInstant(name: String) = node(name)?.let { instant(name, it) }

    /** Absent → null; sent → a change whose value may be null. */
    fun <T> change(
        name: String,
        read: (String) -> T?,
    ): PricingChange<T?>? = if (body.has(name)) PricingChange(read(name)) else null

    fun objects(name: String): List<StrictPricingInput> {
        val node = required(name)
        if (!node.isArray) invalid("$name must be an array", name)
        return node.map { StrictPricingInput(it.takeIf(JsonNode::isObject) ?: invalid("$name must contain objects", name), ROOM_FIELDS) }
    }

    companion object {
        val ROOM_FIELDS = setOf("roomTypeId", "ratePlan")
    }
}

class UpdateRoomTypeRateRequestDeserializer : JsonDeserializer<UpdateRoomTypeRateRequest>() {
    override fun getNullValue(context: DeserializationContext): UpdateRoomTypeRateRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateRoomTypeRateRequest {
        val input = StrictPricingInput(parser, setOf("priceDay", "priceFirstHour", "priceExtraHour", "priceOvernight"))
        return UpdateRoomTypeRateRequest(
            input.long("priceDay"),
            input.long("priceFirstHour"),
            input.long("priceExtraHour"),
            input.long("priceOvernight"),
        )
    }
}

class CreateSeasonRequestDeserializer : JsonDeserializer<CreateSeasonRequest>() {
    override fun getNullValue(context: DeserializationContext): CreateSeasonRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateSeasonRequest {
        val input = StrictPricingInput(parser, setOf("name", "roomTypeId", "fromDate", "toDate", "deltaPct", "isActive"))
        return CreateSeasonRequest(
            input.text("name"),
            input.nullableText("roomTypeId"),
            input.date("fromDate"),
            input.date("toDate"),
            input.int("deltaPct"),
            input.optionalBool("isActive"),
        )
    }
}

class UpdateSeasonRequestDeserializer : JsonDeserializer<UpdateSeasonRequest>() {
    override fun getNullValue(context: DeserializationContext): UpdateSeasonRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateSeasonRequest {
        val input = StrictPricingInput(parser, setOf("name", "roomTypeId", "fromDate", "toDate", "deltaPct", "isActive"))
        if (input.isEmpty()) invalid("At least one field is required")
        return UpdateSeasonRequest(
            input.optionalText("name"),
            input.change("roomTypeId", input::nullableText),
            input.optionalDate("fromDate"),
            input.optionalDate("toDate"),
            input.optionalInt("deltaPct"),
            input.optionalBool("isActive"),
        )
    }
}

class CreateVoucherRequestDeserializer : JsonDeserializer<CreateVoucherRequest>() {
    override fun getNullValue(context: DeserializationContext): CreateVoucherRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateVoucherRequest {
        val input =
            StrictPricingInput(
                parser,
                setOf("code", "type", "value", "maxDiscount", "minSpend", "validFrom", "validTo", "quota", "isActive"),
            )
        return CreateVoucherRequest(
            input.nullableText("code"),
            input.text("type"),
            input.long("value"),
            input.optionalLong("maxDiscount"),
            input.optionalLong("minSpend"),
            input.nullableInstant("validFrom"),
            input.nullableInstant("validTo"),
            input.optionalInt("quota"),
            input.optionalBool("isActive"),
        )
    }
}

class UpdateVoucherRequestDeserializer : JsonDeserializer<UpdateVoucherRequest>() {
    override fun getNullValue(context: DeserializationContext): UpdateVoucherRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateVoucherRequest {
        val input =
            StrictPricingInput(
                parser,
                setOf("code", "version", "type", "value", "maxDiscount", "minSpend", "validFrom", "validTo", "quota", "isActive"),
            )
        if (input.has("code")) invalid("A voucher code cannot be changed", "code")
        return UpdateVoucherRequest(
            input.long("version"),
            input.optionalText("type"),
            input.optionalLong("value"),
            input.optionalLong("maxDiscount"),
            input.optionalLong("minSpend"),
            input.change("validFrom", input::nullableInstant),
            input.change("validTo", input::nullableInstant),
            input.optionalInt("quota"),
            input.optionalBool("isActive"),
        )
    }
}

class QuoteRequestDeserializer : JsonDeserializer<QuoteRequest>() {
    override fun getNullValue(context: DeserializationContext): QuoteRequest = invalid("Body must be an object")

    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): QuoteRequest {
        val input = StrictPricingInput(parser, setOf("checkIn", "checkOut", "rooms", "voucherCode", "bookingId"))
        return QuoteRequest(
            input.instant("checkIn"),
            input.instant("checkOut"),
            input.objects("rooms").map { QuoteRoomRequest(it.text("roomTypeId"), it.nullableText("ratePlan")) },
            input.emptyAsNull("voucherCode"),
            input.nullableText("bookingId"),
        )
    }
}
