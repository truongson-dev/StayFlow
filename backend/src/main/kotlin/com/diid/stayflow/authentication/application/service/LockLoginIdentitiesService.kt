package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.LockLoginIdentitiesCommand
import com.diid.stayflow.authentication.application.port.inbound.LockLoginIdentitiesUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.result.LockLoginIdentitiesResult
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy

class LockLoginIdentitiesService(
    private val identities: LoginIdentityRepository,
    private val policy: CredentialPolicy,
    private val work: IdentityUnitOfWork,
) : LockLoginIdentitiesUseCase {
    override fun execute(command: LockLoginIdentitiesCommand) =
        work.execute {
            when (
                identities.lockAccounts(
                    command.accounts.map { Subject(SubjectType.valueOf(it.type), it.id, it.accommodationId) },
                    command.emails.map(policy::emailKey),
                )
            ) {
                LoginIdentityLock.LOCKED -> LockLoginIdentitiesResult.LOCKED
                LoginIdentityLock.STATE_CHANGED -> LockLoginIdentitiesResult.STATE_CHANGED
            }
        }
}
