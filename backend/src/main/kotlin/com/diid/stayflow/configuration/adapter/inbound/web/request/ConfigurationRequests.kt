package com.diid.stayflow.configuration.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize

/** Plain decoded policy fields (Int/Long/BigInteger/BigDecimal/String/Boolean/null/List/Map); the key decides the type. */
data class ConfigurationValueRequest(
    val fields: Map<String, Any?>,
)

@JsonDeserialize(using = ConfigurationChallengeRequestDeserializer::class)
data class ConfigurationChallengeRequest(
    val value: ConfigurationValueRequest? = null,
    val enabled: Boolean? = null,
)

@JsonDeserialize(using = CreateConfigurationRequestDeserializer::class)
data class CreateConfigurationRequest(
    val key: String,
    val value: ConfigurationValueRequest?,
    val enabled: Boolean?,
    val challengeId: String,
    val code: String,
)

@JsonDeserialize(using = UpdateConfigurationRequestDeserializer::class)
data class UpdateConfigurationRequest(
    val value: ConfigurationValueRequest?,
    val enabled: Boolean?,
    val challengeId: String,
    val code: String,
)

@JsonDeserialize(using = DeleteConfigurationRequestDeserializer::class)
data class DeleteConfigurationRequest(
    val challengeId: String,
    val code: String,
)
