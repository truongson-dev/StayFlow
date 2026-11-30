package com.diid.stayflow.configuration.application.port.inbound

import com.diid.stayflow.configuration.application.command.ConfigurationActor
import com.diid.stayflow.configuration.application.command.PublishAppReleaseCommand
import com.diid.stayflow.configuration.application.command.SaveAppUpdatePolicyCommand
import com.diid.stayflow.configuration.application.result.AppUpdatePolicyResult

interface AppUpdatePolicyUseCase {
    fun published(platform: String): AppUpdatePolicyResult?

    fun list(actor: ConfigurationActor): List<AppUpdatePolicyResult>

    fun save(command: SaveAppUpdatePolicyCommand): AppUpdatePolicyResult

    /** Idempotent: republishing the current build returns it unchanged and writes no history. */
    fun publishRelease(command: PublishAppReleaseCommand): AppUpdatePolicyResult
}
