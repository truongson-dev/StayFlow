package com.diid.stayflow.configuration.application.service

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.command.PublishAppReleaseCommand
import com.diid.stayflow.configuration.application.command.SaveAppUpdatePolicyCommand
import com.diid.stayflow.configuration.application.port.inbound.AppUpdatePolicyUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationUnitOfWork
import com.diid.stayflow.configuration.application.result.AppUpdatePolicyResult
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailure
import com.diid.stayflow.configuration.domain.exception.ConfigurationFailureKind
import com.diid.stayflow.configuration.domain.exception.invalid
import com.diid.stayflow.configuration.domain.model.AppUpdatePolicy
import com.diid.stayflow.configuration.domain.model.ClientPlatform
import com.diid.stayflow.configuration.domain.port.outbound.AppUpdatePolicies
import java.security.MessageDigest
import java.time.Clock

/** [publishToken] is the release pipeline's credential for this environment; blank disables pipeline publication. */
class AppUpdatePolicyService(
    private val policies: AppUpdatePolicies,
    private val work: ConfigurationUnitOfWork,
    private val clock: Clock,
    private val publishToken: String,
) : AppUpdatePolicyUseCase {
    override fun published(platform: String) = work.execute { policies.find(platform(platform))?.takeIf { it.published }?.result() }

    override fun list(actor: ConfigurationActor): List<AppUpdatePolicyResult> {
        requireAdmin(actor)
        return work.execute { ClientPlatform.entries.mapNotNull { policies.find(it)?.result() } }
    }

    override fun save(command: SaveAppUpdatePolicyCommand): AppUpdatePolicyResult {
        requireAdmin(command.actor)
        if (command.expectedRevision < 0 || command.expectedRevision == Long.MAX_VALUE) invalid("Invalid expected revision")
        val platform = platform(command.platform)
        return work.execute {
            // The destination is the pipeline's, never the administrator's: an edit keeps it.
            val policy =
                AppUpdatePolicy(
                    platform,
                    command.version,
                    command.build,
                    command.notes.trim(),
                    command.published,
                    command.expectedRevision + 1,
                    clock.instant(),
                    policies.find(platform)?.actionUrl,
                )
            policies.save(policy, command.expectedRevision, command.actor.id)
            policy.result()
        }
    }

    override fun publishRelease(command: PublishAppReleaseCommand): AppUpdatePolicyResult {
        if (publishToken.isBlank()) {
            throw ConfigurationFailure(
                "APP_RELEASE_PUBLISH_DISABLED",
                ConfigurationFailureKind.FORBIDDEN,
                "Release publication is not configured",
            )
        }
        if (command.token == null || !MessageDigest.isEqual(publishToken.toByteArray(), command.token.toByteArray())) {
            throw ConfigurationFailure(
                "APP_RELEASE_PUBLISH_UNAUTHENTICATED",
                ConfigurationFailureKind.UNAUTHENTICATED,
                "Invalid publish token",
            )
        }
        val platform = platform(command.platform)
        if (platform == ClientPlatform.CONSOLE) invalid("Console releases are not published by the pipeline")
        return work.execute {
            val current = policies.find(platform)
            val shipped =
                AppUpdatePolicy(
                    platform,
                    command.version,
                    command.build,
                    "",
                    true,
                    (current?.revision ?: 0) + 1,
                    clock.instant(),
                    command.actionUrl,
                )
            // A rerun of the same ship keeps the record, including an Administrator's notes or withdrawal.
            // A new build starts without notes: notes written for an earlier build never describe it.
            if (current != null && current.sameRelease(shipped)) {
                current.result()
            } else {
                policies.save(shipped, current?.revision ?: 0, RELEASE_PIPELINE_ACTOR)
                shipped.result()
            }
        }
    }

    private fun requireAdmin(actor: ConfigurationActor) {
        if (actor.type !=
            "ADMIN"
        ) {
            throw ConfigurationFailure("APP_UPDATE_ADMIN_REQUIRED", ConfigurationFailureKind.FORBIDDEN, "System administrator required")
        }
    }

    private fun platform(value: String) = ClientPlatform.entries.find { it.name == value } ?: invalid("Unknown client platform")

    private fun AppUpdatePolicy.result() =
        AppUpdatePolicyResult(platform.name, version, build, notes, destination, published, revision, updatedAt)

    private companion object {
        /** Audit actor of pipeline publications in app_update_policy_history. */
        const val RELEASE_PIPELINE_ACTOR = "release-pipeline"
    }
}
