package com.diid.stayflow.einvoice.domain.service

import com.diid.stayflow.einvoice.domain.exception.invalid
import com.diid.stayflow.einvoice.domain.exception.invalidField
import java.net.URI
import java.time.Instant

/**
 * Value checks of request fields, with the limits of the DiPMS DTOs. Text is trimmed; blank optional text becomes
 * null. Every failure names its request field.
 */
object EinvoiceInput {
    const val MAX_LINES = 80
    const val MAX_QUANTITY = 100_000
    const val MAX_UNIT_PRICE = 1_000_000_000L
    private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

    /** Vietnamese MST: 10 digits for the entity, or 10-3 digits for a dependent branch. */
    private val TAX_CODE = Regex("^\\d{10}(-\\d{3})?$")

    fun required(
        field: String,
        value: String?,
        max: Int,
    ): String = optional(field, value, max) ?: invalidField(field, "$field is required")

    fun optional(
        field: String,
        value: String?,
        max: Int,
    ): String? {
        val text = value?.trim()?.ifEmpty { null } ?: return null
        if (text.length > max) invalidField(field, "$field must be at most $max characters")
        return text
    }

    fun email(
        field: String,
        value: String?,
    ): String? {
        val text = optional(field, value, 160) ?: return null
        if (!EMAIL.matches(text)) invalidField(field, "$field must be an email address")
        return text
    }

    fun taxCode(
        field: String,
        value: String?,
    ): String? {
        val text = optional(field, value, 20) ?: return null
        if (!TAX_CODE.matches(text)) {
            invalid("$field must be 10 digits or 10-3 digits", "EINVOICE_INVALID_TAX_CODE", mapOf("field" to field))
        }
        return text
    }

    /** Absolute http(s) URL. */
    fun url(
        field: String,
        value: String?,
        max: Int,
    ): String? {
        val text = optional(field, value, max) ?: return null
        val uri = runCatching { URI(text) }.getOrNull()
        if (uri == null || uri.scheme?.lowercase() !in setOf("http", "https") || uri.host.isNullOrBlank()) {
            invalidField(field, "$field must be an http(s) URL")
        }
        return text
    }

    fun percent(
        field: String,
        value: Int?,
    ): Int? {
        if (value != null && value !in 0..100) invalidField(field, "$field must be between 0 and 100")
        return value
    }

    fun baseAmount(value: Long?): Long? {
        if (value != null && value < 0) invalidField("baseAmount", "baseAmount cannot be negative")
        return value
    }

    fun notFuture(
        field: String,
        value: Instant?,
        now: Instant,
    ): Instant? {
        if (value != null && value.isAfter(now)) invalidField(field, "$field cannot be in the future")
        return value
    }

    fun line(
        index: Int,
        description: String?,
        unit: String?,
        quantity: Int?,
        unitPrice: Long,
        refType: String?,
        refId: String?,
    ): DraftLine {
        val prefix = "lines[$index]"
        val count = quantity ?: 1
        if (count !in 1..MAX_QUANTITY) invalidField("$prefix.quantity", "quantity must be between 1 and $MAX_QUANTITY")
        if (unitPrice !in -MAX_UNIT_PRICE..MAX_UNIT_PRICE) {
            invalidField("$prefix.unitPrice", "unitPrice must be between -$MAX_UNIT_PRICE and $MAX_UNIT_PRICE")
        }
        return DraftLine(
            required("$prefix.description", description, 300),
            optional("$prefix.unit", unit, 40),
            count,
            unitPrice,
            optional("$prefix.refType", refType, 80),
            optional("$prefix.refId", refId, 80),
        )
    }

    /** An empty list counts as absent, as in DiPMS, so the draft falls back to the folio. */
    fun lineCount(size: Int) {
        if (size > MAX_LINES) invalidField("lines", "lines must hold at most $MAX_LINES items")
    }
}
