package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository

/** Shared authorization helper; public use cases never call one another. */
class OwnerAccountAdministration(
    private val current: CurrentIdentity,
    private val accounts: AccountRepository,
) {
    fun requireAdmin() {
        val actor = current.read() ?: throw IdentityAuthenticationException()
        if (actor.type != "ADMIN" || actor.accommodationId != null) throw IdentityAuthenticationException("AUTHENTICATION_FORBIDDEN")
        accounts.find(Subject(SubjectType.ADMIN, actor.id, null))?.requireActive() ?: throw IdentityAuthenticationException()
    }

    fun owner(
        id: String,
        lock: Boolean = false,
    ) = accounts.find(Subject(SubjectType.OWNER, id, null), lock)
        ?: throw IdentityAuthenticationException("AUTHENTICATION_ACCOUNT_NOT_FOUND")
}
