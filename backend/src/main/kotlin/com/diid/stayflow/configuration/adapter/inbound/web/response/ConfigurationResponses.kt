package com.diid.stayflow.configuration.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class ConfigurationEntryResponse(
    val key: String,
    val id: String?,
    val accommodationId: String,
    val stored: Boolean,
    val source: String,
    val value: Map<String, Any?>?,
    val enabled: Boolean?,
    val createdAt: Instant?,
    val updatedAt: Instant?,
)

/** Top-level fields describe the collection's primary key; [entries] lists every supported key. */
data class ConfigurationCatalogResponse(
    val key: String,
    val kind: String,
    val defaultValue: Map<String, Any?>?,
    val defaultEnabled: Boolean?,
    val entries: List<ConfigurationCatalogEntryResponse>,
)

data class ConfigurationCatalogEntryResponse(
    val key: String,
    val kind: String,
    val defaultValue: Map<String, Any?>?,
    val defaultEnabled: Boolean?,
)

data class ConfigurationChallengeResponse(
    val challengeId: String,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class ConfigurationFailureResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)
