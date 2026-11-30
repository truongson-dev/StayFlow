package com.diid.stayflow.inventory.adapter.inbound.web.request

import com.diid.stayflow.inventory.application.command.DocumentLineCommand
import com.diid.stayflow.inventory.application.command.DocumentPaymentCommand
import com.diid.stayflow.inventory.application.command.FieldUpdate
import com.diid.stayflow.inventory.application.command.OrderItemCommand
import com.diid.stayflow.inventory.application.command.OrderStockDispositionCommand
import com.diid.stayflow.inventory.application.command.OrderStockDispositionItemCommand
import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.time.format.DateTimeParseException

/** Strict decoding at the HTTP edge: unknown fields, fractions, overflow and wrong JSON types name their field. */
private class StrictInventoryInput(
    private val body: JsonNode,
    allowed: Set<String>,
    private val prefix: String = "",
) {
    constructor(parser: JsonParser, allowed: Set<String>) : this(parser.codec.readTree<JsonNode>(parser), allowed)

    init {
        if (!body.isObject) invalid("Request body must be an object")
        body
            .fieldNames()
            .asSequence()
            .firstOrNull { it !in allowed }
            ?.let { invalidField(field(it), "Unknown field ${field(it)}") }
    }

    fun has(name: String) = body.has(name)

    fun text(name: String): String = optionalText(name) ?: invalidField(field(name), "${field(name)} is required")

    fun optionalText(name: String): String? {
        val node = value(name) ?: return null
        if (!node.isTextual) invalidField(field(name), "${field(name)} must be a string")
        return node.textValue()
    }

    fun patchText(name: String): FieldUpdate<String?>? = if (has(name)) FieldUpdate(optionalText(name)) else null

    fun long(name: String): Long = optionalLong(name) ?: invalidField(field(name), "${field(name)} is required")

    /** Whole VND only: `1.5`, `"10"` and values beyond 64 bits are rejected. */
    fun optionalLong(name: String): Long? {
        val node = value(name) ?: return null
        if (!node.isIntegralNumber || !node.canConvertToLong()) invalidField(field(name), "${field(name)} must be a whole number")
        return node.longValue()
    }

    fun int(name: String): Int = optionalInt(name) ?: invalidField(field(name), "${field(name)} is required")

    fun optionalInt(name: String): Int? {
        val node = value(name) ?: return null
        if (!node.isIntegralNumber || !node.canConvertToInt()) invalidField(field(name), "${field(name)} must be a whole number")
        return node.intValue()
    }

    fun optionalBoolean(name: String): Boolean? {
        val node = value(name) ?: return null
        if (!node.isBoolean) invalidField(field(name), "${field(name)} must be true or false")
        return node.booleanValue()
    }

    fun optionalDate(name: String): LocalDate? {
        val text = optionalText(name) ?: return null
        return try {
            LocalDate.parse(text)
        } catch (failure: DateTimeParseException) {
            invalidField(field(name), "${field(name)} must be an ISO date")
        }
    }

    /** Each element is an object read with its own allowed fields, e.g. `lines.qty`. */
    fun <T> optionalList(
        name: String,
        allowed: Set<String>,
        read: (StrictInventoryInput) -> T,
    ): List<T>? {
        val node = value(name) ?: return null
        if (!node.isArray) invalidField(field(name), "${field(name)} must be an array")
        return node.map {
            if (!it.isObject) invalidField(field(name), "${field(name)} must hold objects")
            read(StrictInventoryInput(it, allowed, "${field(name)}."))
        }
    }

    fun <T> list(
        name: String,
        allowed: Set<String>,
        read: (StrictInventoryInput) -> T,
    ): List<T> = optionalList(name, allowed, read) ?: invalidField(field(name), "${field(name)} is required")

    fun <T> optionalObject(
        name: String,
        allowed: Set<String>,
        read: (StrictInventoryInput) -> T,
    ): T? {
        val node = value(name) ?: return null
        if (!node.isObject) invalidField(field(name), "${field(name)} must be an object")
        return read(StrictInventoryInput(node, allowed, "${field(name)}."))
    }

    private fun value(name: String) = body[name]?.takeUnless { it.isNull }

    private fun field(name: String) = prefix + name
}

private val LINE_FIELDS = setOf("itemId", "qty", "unitCost")
private val PAYMENT_FIELDS = setOf("mode", "method", "dueDate")
private val ORDER_ITEM_FIELDS = setOf("itemId", "qty")

private fun line(input: StrictInventoryInput) = DocumentLineCommand(input.text("itemId"), input.int("qty"), input.optionalLong("unitCost"))

private fun payment(input: StrictInventoryInput) =
    input.optionalObject("payment", PAYMENT_FIELDS) {
        DocumentPaymentCommand(it.text("mode"), it.optionalText("method"), it.optionalDate("dueDate"))
    }

private fun orderItem(input: StrictInventoryInput) = OrderItemCommand(input.text("itemId"), input.int("qty"))

private fun stockDisposition(input: StrictInventoryInput) =
    input.optionalObject("stockDisposition", setOf("reason", "items")) { value ->
        OrderStockDispositionCommand(
            value.text("reason"),
            value.list("items", setOf("itemId", "returnedQty", "consumedQty", "wastedQty")) {
                OrderStockDispositionItemCommand(it.text("itemId"), it.int("returnedQty"), it.int("consumedQty"), it.int("wastedQty"))
            },
        )
    }

class CreateSupplierRequestDeserializer : JsonDeserializer<CreateSupplierRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateSupplierRequest {
        val input = StrictInventoryInput(parser, setOf("name", "phone", "email", "taxCode", "address", "note"))
        return CreateSupplierRequest(
            input.optionalText("name"),
            input.optionalText("phone"),
            input.optionalText("email"),
            input.optionalText("taxCode"),
            input.optionalText("address"),
            input.optionalText("note"),
        )
    }
}

class UpdateSupplierRequestDeserializer : JsonDeserializer<UpdateSupplierRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateSupplierRequest {
        val input = StrictInventoryInput(parser, setOf("name", "phone", "email", "taxCode", "address", "note", "isActive"))
        return UpdateSupplierRequest(
            input.optionalText("name"),
            input.patchText("phone"),
            input.patchText("email"),
            input.patchText("taxCode"),
            input.patchText("address"),
            input.patchText("note"),
            input.optionalBoolean("isActive"),
        )
    }
}

class CreateItemRequestDeserializer : JsonDeserializer<CreateItemRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateItemRequest {
        val input = StrictInventoryInput(parser, setOf("name", "type", "group", "unit", "price", "hasVat", "lowThreshold"))
        return CreateItemRequest(
            input.optionalText("name"),
            input.text("type"),
            input.text("group"),
            input.optionalText("unit"),
            input.long("price"),
            input.optionalBoolean("hasVat"),
            input.optionalInt("lowThreshold"),
        )
    }
}

class UpdateItemRequestDeserializer : JsonDeserializer<UpdateItemRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateItemRequest {
        val input = StrictInventoryInput(parser, setOf("name", "group", "unit", "price", "hasVat", "lowThreshold", "isActive"))
        return UpdateItemRequest(
            input.optionalText("name"),
            input.optionalText("group"),
            input.optionalText("unit"),
            input.optionalLong("price"),
            input.optionalBoolean("hasVat"),
            input.optionalInt("lowThreshold"),
            input.optionalBoolean("isActive"),
        )
    }
}

class CreateInternalItemRequestDeserializer : JsonDeserializer<CreateInternalItemRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateInternalItemRequest {
        val input = StrictInventoryInput(parser, setOf("name", "group", "unit", "lowThreshold"))
        return CreateInternalItemRequest(
            input.optionalText("name"),
            input.text("group"),
            input.optionalText("unit"),
            input.optionalInt("lowThreshold"),
        )
    }
}

class UpdateInternalItemRequestDeserializer : JsonDeserializer<UpdateInternalItemRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateInternalItemRequest {
        val input = StrictInventoryInput(parser, setOf("name", "group", "unit", "lowThreshold", "isActive"))
        return UpdateInternalItemRequest(
            input.optionalText("name"),
            input.optionalText("group"),
            input.optionalText("unit"),
            input.optionalInt("lowThreshold"),
            input.optionalBoolean("isActive"),
        )
    }
}

class CreateDocumentRequestDeserializer : JsonDeserializer<CreateDocumentRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateDocumentRequest {
        val input = StrictInventoryInput(parser, setOf("type", "store", "supplierId", "documentDate", "payment", "note", "lines"))
        return CreateDocumentRequest(
            input.text("type"),
            input.optionalText("store"),
            input.optionalText("supplierId"),
            input.optionalDate("documentDate"),
            payment(input),
            input.optionalText("note"),
            input.list("lines", LINE_FIELDS, ::line),
        )
    }
}

class UpdateDocumentRequestDeserializer : JsonDeserializer<UpdateDocumentRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateDocumentRequest {
        val input = StrictInventoryInput(parser, setOf("supplierId", "documentDate", "payment", "note", "lines", "recounted"))
        return UpdateDocumentRequest(
            input.patchText("supplierId"),
            input.optionalDate("documentDate"),
            if (input.has("payment")) FieldUpdate(payment(input)) else null,
            input.patchText("note"),
            input.optionalList("lines", LINE_FIELDS, ::line),
            input.optionalBoolean("recounted"),
        )
    }
}

class ReasonRequestDeserializer : JsonDeserializer<ReasonRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ReasonRequest = ReasonRequest(StrictInventoryInput(parser, setOf("reason")).optionalText("reason"))
}

class CreateServiceOrderRequestDeserializer : JsonDeserializer<CreateServiceOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CreateServiceOrderRequest {
        val input =
            StrictInventoryInput(
                parser,
                setOf("type", "bookingId", "customerName", "note", "serveNow", "paymentMethod", "items", "reservationId"),
            )
        return CreateServiceOrderRequest(
            input.text("type"),
            input.optionalText("bookingId"),
            input.optionalText("customerName"),
            input.optionalText("note"),
            input.optionalBoolean("serveNow"),
            input.optionalText("paymentMethod"),
            input.list("items", ORDER_ITEM_FIELDS, ::orderItem),
            input.optionalText("reservationId"),
        )
    }
}

class PreviewServiceOrderRequestDeserializer : JsonDeserializer<PreviewServiceOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): PreviewServiceOrderRequest {
        val input = StrictInventoryInput(parser, setOf("items"))
        return PreviewServiceOrderRequest(input.list("items", ORDER_ITEM_FIELDS, ::orderItem))
    }
}

class PreviewGuestOrderRequestDeserializer : JsonDeserializer<PreviewGuestOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): PreviewGuestOrderRequest {
        val input = StrictInventoryInput(parser, setOf("items"))
        return PreviewGuestOrderRequest(input.list("items", ORDER_ITEM_FIELDS, ::orderItem))
    }
}

class PlaceGuestOrderRequestDeserializer : JsonDeserializer<PlaceGuestOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): PlaceGuestOrderRequest {
        // Deprecated and ignored: "processId" and "processVersion" are still accepted so older clients keep parsing.
        val input =
            StrictInventoryInput(parser, setOf("settlement", "note", "items", "processId", "processVersion", "caseId", "expectedTotal"))
        return PlaceGuestOrderRequest(
            input.text("settlement"),
            input.optionalText("note"),
            input.list("items", ORDER_ITEM_FIELDS, ::orderItem),
            input.optionalText("caseId"),
            input.optionalLong("expectedTotal"),
        )
    }
}

class UpdateServiceOrderRequestDeserializer : JsonDeserializer<UpdateServiceOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): UpdateServiceOrderRequest {
        val input = StrictInventoryInput(parser, setOf("version", "note", "items", "stockDisposition"))
        return UpdateServiceOrderRequest(
            input.long("version"),
            input.patchText("note"),
            input.optionalList("items", ORDER_ITEM_FIELDS, ::orderItem),
            stockDisposition(input),
        )
    }
}

class CancelServiceOrderRequestDeserializer : JsonDeserializer<CancelServiceOrderRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): CancelServiceOrderRequest {
        val input = StrictInventoryInput(parser, setOf("reason", "stockDisposition"))
        return CancelServiceOrderRequest(input.optionalText("reason"), stockDisposition(input))
    }
}

class ChangeServiceOrderStatusRequestDeserializer : JsonDeserializer<ChangeServiceOrderStatusRequest>() {
    override fun deserialize(
        parser: JsonParser,
        context: DeserializationContext,
    ): ChangeServiceOrderStatusRequest {
        val input = StrictInventoryInput(parser, setOf("status", "paymentMethod"))
        return ChangeServiceOrderStatusRequest(input.text("status"), input.optionalText("paymentMethod"))
    }
}
