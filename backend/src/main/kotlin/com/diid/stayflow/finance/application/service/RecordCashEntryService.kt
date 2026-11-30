package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.RecordCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.RecordCashEntryUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.RecordedCashEntryResult
import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.model.parseEnum
import java.util.UUID

class RecordCashEntryService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val book: CashBook,
) : RecordCashEntryUseCase {
    override fun execute(command: RecordCashEntryCommand) =
        financeOperation {
            work.execute {
                val actor = command.actor?.let { FinanceActorRef(it.type, it.id) }
                val scope = access.system(command.accommodationId, actor, write = true)
                val refType = parseEnum(CashRefType.entries, command.refType, "refType")
                if (refType !in
                    EXTERNAL_OWNERS
                ) {
                    invalidField("refType", "Only payments, walk-in orders and stock receipts record cash lines")
                }
                val method = PaymentMethod.parse(command.method)
                val idempotency =
                    command.idempotencyKey?.let { CashIdempotency(it, command.requestFingerprint.orEmpty()) }
                if (idempotency == null && command.requestFingerprint != null) invalid("A request fingerprint needs its key")
                val entry =
                    CashEntry.record(
                        UUID.randomUUID().toString(),
                        scope.id,
                        null,
                        scope.today,
                        parseEnum(CashDirection.entries, command.direction, "direction"),
                        parseEnum(CashGroup.entries, command.group, "group"),
                        command.amount,
                        method,
                        CashEntryRef(refType, command.refId),
                        command.note,
                        idempotency,
                        actor,
                        scope.now,
                    )
                val posted = book.record(scope, entry)
                RecordedCashEntryResult(posted.id, posted.shiftId, posted.businessDate)
            }
        }

    private companion object {
        val EXTERNAL_OWNERS = setOf(CashRefType.PAYMENT, CashRefType.SERVICE_ORDER, CashRefType.INVENTORY_DOCUMENT)
    }
}
