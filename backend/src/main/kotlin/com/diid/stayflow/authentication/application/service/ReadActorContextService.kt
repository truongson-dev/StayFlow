package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authentication.application.result.ActorContextResult
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository

/** Reads only identity ownership data: deliberately independent of property availability and authorization. */
class ReadActorContextService(
    private val accounts: AccountRepository,
    private val transaction: AuthenticationTransaction,
) : ReadActorContextUseCase {
    override fun execute(query: ReadActorContextQuery): ActorContextResult? =
        transaction.execute context@{
            val subject =
                runCatching { Subject(SubjectType.valueOf(query.type), query.id, query.accommodationId) }.getOrNull()
                    ?: return@context null
            val account = accounts.find(subject, query.lock) ?: return@context null
            ActorContextResult(
                subject.type.name,
                subject.id,
                subject.accommodationId,
                account.email,
                account.active,
                account.name,
                account.phone,
            )
        }
}
