package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.configuration.application.port.inbound.ReadPmsPoliciesUseCase
import com.diid.stayflow.configuration.application.result.PmsPoliciesUnavailable
import com.diid.stayflow.guest.application.port.outbound.GuestRetention
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind

class ConfigurationGuestRetentionAdapter(
    private val policies: ReadPmsPoliciesUseCase,
) : GuestRetentionPolicies {
    override fun retention(accommodationId: String): GuestRetention {
        val policy =
            try {
                policies.execute(accommodationId).identityRetention
            } catch (_: PmsPoliciesUnavailable) {
                throw GuestFailure("GUEST_UNAVAILABLE", GuestFailureKind.UNAVAILABLE, "Retention policy is unavailable")
            }
        return GuestRetention(policy.purgeAfterCheckoutHours, policy.unusedDeclarationDays)
    }
}
