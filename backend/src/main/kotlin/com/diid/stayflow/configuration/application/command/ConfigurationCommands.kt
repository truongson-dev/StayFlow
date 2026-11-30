package com.diid.stayflow.configuration.application.command

import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.model.ConfigurationValue

data class ConfigurationActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

data class CreateConfigurationCommand(
    val actor: ConfigurationActor,
    val accommodationId: String,
    val kind: ConfigurationKind,
    val key: String,
    val value: ConfigurationValue,
)

data class UpdateConfigurationCommand(
    val actor: ConfigurationActor,
    val accommodationId: String,
    val kind: ConfigurationKind,
    val key: String,
    val value: ConfigurationValue,
)

data class DeleteConfigurationCommand(
    val actor: ConfigurationActor,
    val accommodationId: String,
    val kind: ConfigurationKind,
    val key: String,
)

data class VerifiedCreateConfigurationCommand(
    val action: CreateConfigurationCommand,
    val challengeId: String,
    val code: String,
)

data class VerifiedUpdateConfigurationCommand(
    val action: UpdateConfigurationCommand,
    val challengeId: String,
    val code: String,
)

data class VerifiedDeleteConfigurationCommand(
    val action: DeleteConfigurationCommand,
    val challengeId: String,
    val code: String,
)
