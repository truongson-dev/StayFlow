package com.diid.stayflow.notification.adapter.outbound.persistence

import com.fasterxml.jackson.databind.ObjectMapper

/** Stores notification params as a flat jsonb object; rows written before params existed read as empty. */
internal object NotificationParamsJson {
    private val mapper = ObjectMapper()

    fun write(params: Map<String, Any>): String? = params.takeIf { it.isNotEmpty() }?.let(mapper::writeValueAsString)

    /** A single bound jsonb value avoids PostgreSQL's parameter limit for large visibility sets. */
    fun stringArray(values: Set<String>): String = mapper.writeValueAsString(values.sorted())

    fun read(json: String?): Map<String, Any> =
        json
            ?.let { mapper.readValue(it, Map::class.java) }
            ?.entries
            ?.mapNotNull { (key, value) -> if (key is String && value != null) key to value else null }
            ?.toMap()
            .orEmpty()
}
