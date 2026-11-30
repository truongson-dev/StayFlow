package com.diid.stayflow.configuration.application.result

import java.time.Instant

/** [value] is the policy's canonical field map (stable order); null for system flags. */
data class ConfigurationEntryResult(
    val key: String,
    val id: String?,
    val accommodationId: String,
    val stored: Boolean,
    val value: Map<String, Any?>?,
    val enabled: Boolean?,
    val createdAt: Instant?,
    val updatedAt: Instant?,
)

data class ConfigurationChallengeResult(
    val challengeId: String,
)

data class ConfigurationCatalogEntryResult(
    val key: String,
    val kind: String,
    val defaultValue: Map<String, Any?>?,
    val defaultEnabled: Boolean?,
)

/** [primary] keeps the single-key catalog shape; [entries] lists every supported key of the collection. */
data class ConfigurationCatalogResult(
    val primary: ConfigurationCatalogEntryResult,
    val entries: List<ConfigurationCatalogEntryResult>,
)
