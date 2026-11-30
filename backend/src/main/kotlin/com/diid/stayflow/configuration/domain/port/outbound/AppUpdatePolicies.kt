package com.diid.stayflow.configuration.domain.port.outbound

import com.diid.stayflow.configuration.domain.model.AppUpdatePolicy
import com.diid.stayflow.configuration.domain.model.ClientPlatform

interface AppUpdatePolicies {
    fun find(platform: ClientPlatform): AppUpdatePolicy?

    /** Atomic compare-and-set and audit; caller owns the transaction. */
    fun save(
        policy: AppUpdatePolicy,
        expectedRevision: Long,
        actorId: String,
    )
}
