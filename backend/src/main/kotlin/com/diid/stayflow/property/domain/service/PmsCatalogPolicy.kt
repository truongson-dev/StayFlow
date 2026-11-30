package com.diid.stayflow.property.domain.service

import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.RoomStatus
import java.text.Normalizer

/** Exact normalized matching within an accommodation; never guesses between duplicate names. */
class PmsCatalogPolicy {
    fun key(value: String): String = Normalizer.normalize(value.trim(), Normalizer.Form.NFC)

    fun requireDistinct(values: List<String>) {
        if (values.any { key(it).isBlank() } ||
            values.map(::key).distinct().size != values.size
        ) {
            invalid("PMS snapshot contains blank or duplicate identifiers")
        }
    }

    fun <T : CatalogResource> match(
        rows: List<T>,
        code: String?,
        name: String,
        label: (T) -> String?,
    ): T? {
        val byCode = code?.takeIf(String::isNotBlank)?.let { value -> rows.filter { key(it.code) == key(value) } }.orEmpty()
        val byName = rows.filter { label(it)?.let(::key) == key(name) }
        if (byCode.size > 1 || byName.size > 1 ||
            (byCode.isNotEmpty() && byName.isNotEmpty() && byCode.single().id != byName.single().id)
        ) {
            conflict("Ambiguous PMS resource: $name", "PROPERTY_PMS_AMBIGUOUS_RESOURCE", mapOf("name" to name))
        }
        val match = byCode.singleOrNull() ?: byName.singleOrNull()
        if (match != null && !match.isActive) {
            conflict("PMS resource is inactive: $name", "PROPERTY_PMS_RESOURCE_INACTIVE", mapOf("name" to name))
        }
        return match
    }

    fun requireStatus(status: String) {
        if (status !in RoomStatus.allowedCodes) invalid("Unsupported PMS room status")
    }
}
