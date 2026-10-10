package com.diid.stayflow.configuration.application.port.outbound

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.domain.model.ConfigurationScope

interface ConfigurationUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface ConfigurationIdentity {
    fun current(): ConfigurationActor
}

interface ConfigurationAuthorization {
    fun isTenantAdministrator(
        actor: ConfigurationActor,
        accommodationId: String,
    ): Boolean = false

    fun requirePermission(
        actor: ConfigurationActor,
        accommodationId: String,
        permission: String,
        lock: Boolean = false,
    )
}

interface ConfigurationProperties {
    /** Property owns the scope lock; mutations hold it through commit, including creation of an absent key. */
    fun find(
        accommodationId: String,
        lock: Boolean = false,
    ): ConfigurationScope?
}

interface ConfigurationActionVerification {
    fun request(
        actor: ConfigurationActor,
        material: ConfigurationVerificationAction,
    ): String

    fun consume(
        actor: ConfigurationActor,
        material: ConfigurationVerificationAction,
        challengeId: String,
        code: String,
    ): Boolean
}
