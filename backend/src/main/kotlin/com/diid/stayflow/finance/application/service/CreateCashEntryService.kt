package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.command.CreateCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.CreateCashEntryUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent
import com.diid.stayflow.finance.application.port.outbound.FinanceLocks
import com.diid.stayflow.finance.application.port.outbound.FinanceTasks
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.CashEntryResult
import com.diid.stayflow.finance.domain.exception.invalidField
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository
import java.util.UUID

/** Manual cash line; a `taskId` books a maintenance cost (`OUT / OTHER_OUT`) against that task. */
class CreateCashEntryService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val locks: FinanceLocks,
    private val entries: CashEntryRepository,
    private val tasks: FinanceTasks,
    private val book: CashBook,
    private val audit: FinanceAudit,
) : CreateCashEntryUseCase {
    override fun execute(command: CreateCashEntryCommand): CashEntryResult =
        financeOperation {
            work.execute {
                val scope = access.require(command.accommodationId, FinancePermission.ENTRY_CREATE, write = true)
                val taskId = command.taskId?.trim()?.takeIf { it.isNotEmpty() }
                val idempotency =
                    CashIdempotency(
                        command.idempotencyKey,
                        fingerprint(
                            command.direction,
                            command.group,
                            command.amount,
                            command.method,
                            command.note?.trim()?.takeIf { it.isNotEmpty() },
                            taskId,
                        ),
                    )
                locks.acquire(scope.id, "finance:cash-entry:${idempotency.key}")
                val stored = entries.findByIdempotencyKey(scope.id, idempotency.key)
                stored?.idempotency?.requireSameRequest(idempotency)
                (stored ?: record(scope, command, taskId, idempotency)).result()
            }
        }

    private fun record(
        scope: FinanceScope,
        command: CreateCashEntryCommand,
        taskId: String?,
        idempotency: CashIdempotency,
    ): CashEntry {
        val direction = parseEnum(CashDirection.entries, command.direction, "direction")
        val group = parseEnum(CashGroup.entries, command.group, "group")
        group.requireManual(direction)
        val method = PaymentMethod.parse(command.method)
        val ref = taskId?.let { maintenance(scope.id, it, direction, group) }
        val entry =
            CashEntry.record(
                UUID.randomUUID().toString(),
                scope.id,
                null,
                scope.today,
                direction,
                group,
                command.amount,
                method,
                ref,
                command.note,
                idempotency,
                scope.author(),
                scope.now,
            )
        // Input is validated first so a bad line is reported as such, never as a shift failure.
        val recorded = book.record(scope, entry)
        audit.record(
            FinanceAuditEvent(
                scope.id,
                "finance.cash_entry.created",
                scope.actor?.type ?: "SYSTEM",
                scope.actor?.id,
                "cash_entry",
                recorded.id,
                scope.now,
                before = emptyMap(),
                after =
                    mapOf(
                        "direction" to command.direction,
                        "group" to command.group,
                        "amount" to command.amount,
                        "method" to command.method,
                    ),
                links =
                    taskId
                        ?.let {
                            mapOf("task" to it)
                        }.orEmpty(),
            ),
        )
        return recorded
    }

    private fun maintenance(
        accommodationId: String,
        taskId: String,
        direction: CashDirection,
        group: CashGroup,
    ): CashEntryRef {
        if (direction != CashDirection.OUT || group != CashGroup.OTHER_OUT) {
            invalidField("taskId", "A maintenance cost is an OUT / OTHER_OUT line")
        }
        if (tasks.categories(accommodationId, setOf(taskId))[taskId] != MAINTENANCE) {
            invalidField("taskId", "taskId must be a maintenance task of this accommodation")
        }
        return CashEntryRef(CashRefType.TASK, taskId)
    }

    private companion object {
        const val MAINTENANCE = "maintenance"
    }
}
