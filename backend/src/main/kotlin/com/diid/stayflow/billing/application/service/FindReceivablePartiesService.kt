package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.FindReceivablePartiesUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingReceivables
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.FindReceivablePartiesQuery
import com.diid.stayflow.billing.application.result.ReceivablePartyResult

/**
 * The step before "Chuyển công nợ", so it asks for the transfer permission and not for debt reading. The name and
 * contact are what a new debt is opened with; the amount owed goes to an actor who could read those debts anyway.
 */
class FindReceivablePartiesService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val receivables: BillingReceivables,
) : FindReceivablePartiesUseCase {
    override fun execute(query: FindReceivablePartiesQuery) =
        billingOperation {
            work.execute {
                val scope = access.require(query.accommodationId, BillingPermission.FOLIO_TRANSFER_RECEIVABLE)
                val seesRemaining = access.allows(scope, BillingPermission.DEBT_READ)
                receivables.parties(scope.id, query.search, query.size).map {
                    ReceivablePartyResult(
                        it.name,
                        it.contact?.name,
                        it.contact?.phone,
                        it.contact?.email,
                        it.remaining.takeIf { seesRemaining },
                    )
                }
            }
        }
}
