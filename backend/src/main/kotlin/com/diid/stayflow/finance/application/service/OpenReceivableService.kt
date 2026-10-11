package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.OpenReceivableCommand
import com.diid.stayflow.finance.application.port.inbound.OpenReceivableUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.OpenedReceivableResult
import com.diid.stayflow.finance.domain.exception.conflict
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtContact
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository
import java.util.UUID

class OpenReceivableService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
    private val codes: DebtCodes,
) : OpenReceivableUseCase {
    override fun execute(command: OpenReceivableCommand) =
        financeOperation {
            work.execute {
                val actor = command.actor?.let { FinanceActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, actor, write = true)
                val source = DebtSource(command.sourceType, command.sourceId)
                val contact =
                    if (command.personalContact) {
                        DebtContact.usable(command.contactName, command.contactPhone, command.contactEmail)
                    } else {
                        DebtContact.of(command.contactName, command.contactPhone, command.contactEmail)
                    }
                if (debts.findActiveBySource(scope.id, source) != null) conflict("The document already has an active receivable")
                val debt =
                    Debt.open(
                        UUID.randomUUID().toString(),
                        scope.id,
                        codes.next(scope),
                        DebtKind.AR,
                        null,
                        source,
                        command.partyName,
                        command.total,
                        null,
                        command.note,
                        actor,
                        scope.now,
                        bookingId = command.bookingId,
                        contact = contact,
                        personalContact = command.personalContact,
                    )
                debts.insert(debt)
                OpenedReceivableResult(debt.id, debt.code)
            }
        }
}
