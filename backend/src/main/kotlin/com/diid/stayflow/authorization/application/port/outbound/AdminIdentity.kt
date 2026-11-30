package com.diid.stayflow.authorization.application.port.outbound
import com.diid.stayflow.authorization.domain.model.AdminActor

interface AdminIdentity {
    fun current(): AdminActor

    fun prepareLocks(actors: List<AdminActor>)

    fun find(
        actor: AdminActor,
        lock: Boolean = false,
    ): AdminIdentityContext?
}

data class AdminIdentityContext(
    val email: String?,
    val active: Boolean,
    /** The Admin's display name; null for an Agency, which the Agency directory names. */
    val name: String? = null,
    val agencyOrganizationId: String? = null,
    val agencyAdministrator: Boolean = false,
    val agencyAccountIds: Set<String> = emptySet(),
    val agencyRole: String? = null,
)
