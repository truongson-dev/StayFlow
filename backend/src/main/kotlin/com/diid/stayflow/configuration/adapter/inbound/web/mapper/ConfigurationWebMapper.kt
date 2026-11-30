package com.diid.stayflow.configuration.adapter.inbound.web.mapper

import com.diid.stayflow.configuration.adapter.inbound.web.request.ConfigurationChallengeRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.ConfigurationValueRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.CreateConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.DeleteConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.UpdateConfigurationRequest
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationCatalogEntryResponse
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationCatalogResponse
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationChallengeResponse
import com.diid.stayflow.configuration.adapter.inbound.web.response.ConfigurationEntryResponse
import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.command.CreateConfigurationCommand
import com.diid.stayflow.configuration.application.command.DeleteConfigurationCommand
import com.diid.stayflow.configuration.application.command.UpdateConfigurationCommand
import com.diid.stayflow.configuration.application.command.VerifiedCreateConfigurationCommand
import com.diid.stayflow.configuration.application.command.VerifiedDeleteConfigurationCommand
import com.diid.stayflow.configuration.application.command.VerifiedUpdateConfigurationCommand
import com.diid.stayflow.configuration.application.result.ConfigurationCatalogEntryResult
import com.diid.stayflow.configuration.application.result.ConfigurationCatalogResult
import com.diid.stayflow.configuration.application.result.ConfigurationChallengeResult
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult
import com.diid.stayflow.configuration.domain.exception.invalid
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.model.ConfigurationValue
import com.diid.stayflow.configuration.domain.model.ReminderEnabledValue
import org.springframework.stereotype.Component

@Component
class ConfigurationWebMapper {
    fun createChallenge(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        key: String,
        request: ConfigurationChallengeRequest,
    ) = CreateConfigurationCommand(actor, scope, kind(collection), key, value(kind(collection), key, request.value, request.enabled))

    fun updateChallenge(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        key: String,
        request: ConfigurationChallengeRequest,
    ) = UpdateConfigurationCommand(actor, scope, kind(collection), key, value(kind(collection), key, request.value, request.enabled))

    fun deleteChallenge(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        key: String,
        request: ConfigurationChallengeRequest?,
    ): DeleteConfigurationCommand {
        if (request?.value != null || request?.enabled != null) invalid("Delete does not accept a value")
        return DeleteConfigurationCommand(actor, scope, kind(collection), key)
    }

    fun create(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        request: CreateConfigurationRequest,
    ) = VerifiedCreateConfigurationCommand(
        CreateConfigurationCommand(
            actor,
            scope,
            kind(collection),
            request.key,
            value(kind(collection), request.key, request.value, request.enabled),
        ),
        request.challengeId,
        request.code,
    )

    fun update(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        key: String,
        request: UpdateConfigurationRequest,
    ) = VerifiedUpdateConfigurationCommand(
        UpdateConfigurationCommand(actor, scope, kind(collection), key, value(kind(collection), key, request.value, request.enabled)),
        request.challengeId,
        request.code,
    )

    fun delete(
        actor: ConfigurationActor,
        scope: String,
        collection: String,
        key: String,
        request: DeleteConfigurationRequest,
    ) = VerifiedDeleteConfigurationCommand(
        DeleteConfigurationCommand(actor, scope, kind(collection), key),
        request.challengeId,
        request.code,
    )

    private fun value(
        kind: ConfigurationKind,
        key: String,
        value: ConfigurationValueRequest?,
        enabled: Boolean?,
    ): ConfigurationValue =
        when (kind) {
            ConfigurationKind.BUSINESS_POLICY -> {
                if (value == null || enabled != null) invalid("Business policy requires value and does not accept enabled")
                (BusinessPolicyKey.find(key) ?: invalid("Unknown configuration key")).parse(value.fields)
            }

            ConfigurationKind.SYSTEM_FLAG -> {
                if (enabled == null || value != null) invalid("System flag requires enabled and does not accept value")
                ReminderEnabledValue(enabled)
            }
        }

    fun kind(collection: String) =
        when (collection) {
            "business-policies" -> ConfigurationKind.BUSINESS_POLICY
            "system-flags" -> ConfigurationKind.SYSTEM_FLAG
            else -> invalid("Unknown configuration collection")
        }

    fun response(result: ConfigurationEntryResult) =
        ConfigurationEntryResponse(
            result.key,
            result.id,
            result.accommodationId,
            result.stored,
            if (result.stored) "STORED" else "DEFAULT",
            result.value,
            result.enabled,
            result.createdAt,
            result.updatedAt,
        )

    fun response(result: ConfigurationCatalogResult) =
        result.primary.let {
            ConfigurationCatalogResponse(it.key, it.kind, it.defaultValue, it.defaultEnabled, result.entries.map(::entry))
        }

    private fun entry(result: ConfigurationCatalogEntryResult) =
        ConfigurationCatalogEntryResponse(result.key, result.kind, result.defaultValue, result.defaultEnabled)

    fun response(result: ConfigurationChallengeResult) = ConfigurationChallengeResponse(result.challengeId)
}
