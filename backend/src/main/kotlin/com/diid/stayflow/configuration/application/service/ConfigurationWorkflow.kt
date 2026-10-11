package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.command.CreateConfigurationCommand
import com.diid.stayflow.configuration.application.command.DeleteConfigurationCommand
import com.diid.stayflow.configuration.application.command.UpdateConfigurationCommand
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationActionVerification
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAudit
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuditEvent
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationHousekeeping
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationVerificationAction
import com.diid.stayflow.configuration.application.query.ConfigurationQuery
import com.diid.stayflow.configuration.application.result.ConfigurationCatalogEntryResult
import com.diid.stayflow.configuration.application.result.ConfigurationCatalogResult
import com.diid.stayflow.configuration.application.result.ConfigurationChallengeResult
import com.diid.stayflow.configuration.application.result.ConfigurationEntryResult
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
import com.diid.stayflow.configuration.domain.exception.conflict
import com.diid.stayflow.configuration.domain.exception.invalid
import com.diid.stayflow.configuration.domain.exception.missing
import com.diid.stayflow.configuration.domain.model.BusinessPolicy
import com.diid.stayflow.configuration.domain.model.BusinessPolicyKey
import com.diid.stayflow.configuration.domain.model.BusinessPolicyValue
import com.diid.stayflow.configuration.domain.model.ConfigurationKind
import com.diid.stayflow.configuration.domain.model.ConfigurationOperation
import com.diid.stayflow.configuration.domain.model.ConfigurationValue
import com.diid.stayflow.configuration.domain.model.HousekeepingValue
import com.diid.stayflow.configuration.domain.model.ProcessMonitoringValue
import com.diid.stayflow.configuration.domain.model.ReminderEnabledValue
import com.diid.stayflow.configuration.domain.model.SystemFlag
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationRepository
import com.diid.stayflow.configuration.domain.port.outbound.ConfigurationSnapshot
import java.time.Clock
import java.util.UUID

class ConfigurationWorkflow(
    private val work: ConfigurationUnitOfWork,
    private val repository: ConfigurationRepository,
    private val access: ConfigurationAccess,
    private val verification: ConfigurationActionVerification,
    private val clock: Clock,
    private val housekeeping: ConfigurationHousekeeping,
    private val audit: ConfigurationAudit,
) {
    internal fun read(query: ConfigurationQuery): ConfigurationEntryResult =
        work.execute {
            query.key?.let(query.kind::requireKey)
            access.require(query.actor, query.accommodationId, query.kind, "read")
            result(query.accommodationId, query.kind, query.key ?: query.kind.primaryKey, repository.snapshot(query.accommodationId))
        }

    /** Every supported key of the collection, stored or default, in catalog order. */
    internal fun list(query: ConfigurationQuery): List<ConfigurationEntryResult> =
        work.execute {
            query.key?.let(query.kind::requireKey)
            access.require(query.actor, query.accommodationId, query.kind, "read")
            val snapshot = repository.snapshot(query.accommodationId)
            (query.key?.let(::listOf) ?: query.kind.keys).map { result(query.accommodationId, query.kind, it, snapshot) }
        }

    internal fun catalog(query: ConfigurationQuery): ConfigurationCatalogResult =
        work.execute {
            access.require(query.actor, query.accommodationId, query.kind, "read")
            val entries =
                query.kind.keys.map { key ->
                    ConfigurationCatalogEntryResult(
                        key,
                        query.kind.name,
                        BusinessPolicyKey.find(key)?.defaultValue?.fields(),
                        if (query.kind == ConfigurationKind.SYSTEM_FLAG) true else null,
                    )
                }
            ConfigurationCatalogResult(entries.first(), entries)
        }

    internal fun requestChallenge(command: ConfigurationMutationCommand): ConfigurationChallengeResult =
        work.execute {
            access.require(command.actor, command.accommodationId, command.kind, command.operation.name.lowercase())
            val before = repository.snapshot(command.accommodationId)
            requireOperation(command, before)
            ConfigurationChallengeResult(verification.request(command.actor, material(command, before)))
        }

    internal fun mutate(command: VerifiedConfigurationCommand): ConfigurationEntryResult {
        val outcome =
            work.execute transaction@{
                val action = command.action
                access.require(action.actor, action.accommodationId, action.kind, action.operation.name.lowercase())
                val before = repository.snapshot(action.accommodationId)
                val binding = material(action, before)
                // Recheck authorization and state under the accommodation write lock.
                access.require(action.actor, action.accommodationId, action.kind, action.operation.name.lowercase(), true)
                val locked = repository.snapshot(action.accommodationId)
                if (binding != material(action, locked)) {
                    conflict("Configuration changed during the operation", "CONFIGURATION_STALE_VERIFICATION")
                }
                requireOperation(action, locked)
                when (action.kind) {
                    ConfigurationKind.BUSINESS_POLICY -> {
                        when (action.operation) {
                            ConfigurationOperation.CREATE -> {
                                repository.save(
                                    BusinessPolicy.create(
                                        UUID.randomUUID().toString(),
                                        action.accommodationId,
                                        action.value as BusinessPolicyValue,
                                        clock.instant(),
                                    ),
                                )
                            }

                            ConfigurationOperation.UPDATE -> {
                                repository.save(
                                    locked.policy(action.policyKey())!!.update(action.value as BusinessPolicyValue, clock.instant()),
                                )
                            }

                            ConfigurationOperation.DELETE -> {
                                repository.delete(locked.policy(action.policyKey())!!)
                            }
                        }
                    }

                    ConfigurationKind.SYSTEM_FLAG -> {
                        when (action.operation) {
                            ConfigurationOperation.CREATE -> {
                                repository.save(
                                    SystemFlag.create(
                                        UUID.randomUUID().toString(),
                                        action.accommodationId,
                                        (action.value as ReminderEnabledValue).enabled,
                                        clock.instant(),
                                    ),
                                )
                            }

                            ConfigurationOperation.UPDATE -> {
                                repository.save(
                                    locked.systemFlag!!.update((action.value as ReminderEnabledValue).enabled, clock.instant()),
                                )
                            }

                            ConfigurationOperation.DELETE -> {
                                repository.delete(locked.systemFlag!!)
                            }
                        }
                    }
                }
                val after = repository.snapshot(action.accommodationId)
                val previous = result(action.accommodationId, action.kind, action.key, locked)
                val updated = result(action.accommodationId, action.kind, action.key, after)
                audit.record(
                    ConfigurationAuditEvent(
                        action.accommodationId,
                        "configuration." + action.operation.name.lowercase(),
                        action.actor.type,
                        action.actor.id,
                        "configuration",
                        action.key,
                        clock.instant(),
                        changes =
                            mapOf(
                                "value" to mapOf("before" to previous.value, "after" to updated.value),
                                "enabled" to mapOf("before" to previous.enabled, "after" to updated.enabled),
                            ),
                        details = mapOf("key" to action.key),
                    ),
                )
                updated
            }
        return outcome
    }

    private fun requireOperation(
        command: ConfigurationMutationCommand,
        snapshot: ConfigurationSnapshot,
    ) {
        val present =
            if (command.kind ==
                ConfigurationKind.BUSINESS_POLICY
            ) {
                snapshot.policy(command.policyKey()) != null
            } else {
                snapshot.systemFlag != null
            }
        if (command.operation == ConfigurationOperation.CREATE && present) {
            conflict("Configuration key already exists", "CONFIGURATION_KEY_EXISTS")
        }
        if (command.operation != ConfigurationOperation.CREATE && !present) missing()
        if (command.value is ProcessMonitoringValue && command.operation != ConfigurationOperation.DELETE) {
            val current = snapshot.effective(BusinessPolicyKey.PROCESS_MONITORING) as ProcessMonitoringValue
            if (command.value.revision.toLong() != current.revision.toLong() + 1) {
                conflict("Process thresholds changed; reload before applying", "CONFIGURATION_STALE_VERIFICATION")
            }
        }
        if ((command.value as? HousekeepingValue)?.inspectionRequired == true && !housekeeping.hasInspector(command.accommodationId)) {
            conflict(
                "An active manager with inspection read, claim, evidence and completion access is required",
                "CONFIGURATION_INSPECTION_MANAGER_REQUIRED",
            )
        }
    }

    /** Length prefixes make the server-generated binding unambiguous; include state to reject stale/no-op updates. */
    private fun material(
        command: ConfigurationMutationCommand,
        snapshot: ConfigurationSnapshot,
    ): ConfigurationVerificationAction {
        val state =
            when (command.kind) {
                ConfigurationKind.BUSINESS_POLICY -> {
                    snapshot.policy(command.policyKey())?.let { listOf(it.id, it.createdAt, it.updatedAt) + it.value.fields().values }
                }

                ConfigurationKind.SYSTEM_FLAG -> {
                    snapshot.systemFlag?.let { listOf(it.id, it.createdAt, it.updatedAt, it.enabled) }
                }
            } ?: listOf("ABSENT")
        val value =
            when (val v = command.value) {
                is BusinessPolicyValue -> v.fields().values.toList()
                is ReminderEnabledValue -> listOf(v.enabled)
                null -> emptyList()
            }
        val binding =
            (
                listOf(
                    "configuration:v1",
                    command.actor.type,
                    command.actor.id,
                    command.actor.accommodationId ?: "",
                    command.accommodationId,
                    command.kind,
                    command.key,
                    command.operation,
                ) +
                    value +
                    state
            ).joinToString("") { it.toString().let { text -> "${text.length}:$text" } }
        return ConfigurationVerificationAction(
            "configuration.${command.kind.name.lowercase()}.${command.key}.${command.operation.name.lowercase()}",
            command.accommodationId,
            binding,
        )
    }

    private fun result(
        scope: String,
        kind: ConfigurationKind,
        key: String,
        snapshot: ConfigurationSnapshot,
    ): ConfigurationEntryResult =
        when (kind) {
            ConfigurationKind.BUSINESS_POLICY -> {
                val policyKey = BusinessPolicyKey.find(key) ?: invalid("Unknown configuration key")
                snapshot.policy(policyKey).let {
                    ConfigurationEntryResult(
                        key,
                        it?.id,
                        scope,
                        it != null,
                        (it?.value ?: policyKey.defaultValue).fields(),
                        null,
                        it?.createdAt,
                        it?.updatedAt,
                    )
                }
            }

            ConfigurationKind.SYSTEM_FLAG -> {
                snapshot.systemFlag.let {
                    ConfigurationEntryResult(
                        key,
                        it?.id,
                        scope,
                        it != null,
                        null,
                        it?.enabled ?: true,
                        it?.createdAt,
                        it?.updatedAt,
                    )
                }
            }
        }
}

/** Workflow-only normalization; public inbound contracts fix the operation in their command type. */
internal data class ConfigurationMutationCommand(
    val actor: ConfigurationActor,
    val accommodationId: String,
    val kind: ConfigurationKind,
    val key: String,
    val operation: ConfigurationOperation,
    val value: ConfigurationValue?,
) {
    init {
        kind.requireKey(key)
        if (accommodationId.isBlank()) invalid("Accommodation is required")
        if (operation == ConfigurationOperation.DELETE) {
            if (value != null) invalid("Delete does not accept a value")
        } else if ((kind == ConfigurationKind.BUSINESS_POLICY && (value as? BusinessPolicyValue)?.policyKey?.key != key) ||
            (kind == ConfigurationKind.SYSTEM_FLAG && value !is ReminderEnabledValue)
        ) {
            invalid("Configuration value is required")
        }
    }

    fun policyKey(): BusinessPolicyKey = BusinessPolicyKey.find(key) ?: invalid("Unknown configuration key")
}

internal data class VerifiedConfigurationCommand(
    val action: ConfigurationMutationCommand,
    val challengeId: String,
    val code: String,
)

internal fun CreateConfigurationCommand.toAction() =
    ConfigurationMutationCommand(actor, accommodationId, kind, key, ConfigurationOperation.CREATE, value)

internal fun UpdateConfigurationCommand.toAction() =
    ConfigurationMutationCommand(actor, accommodationId, kind, key, ConfigurationOperation.UPDATE, value)

internal fun DeleteConfigurationCommand.toAction() =
    ConfigurationMutationCommand(actor, accommodationId, kind, key, ConfigurationOperation.DELETE, null)
