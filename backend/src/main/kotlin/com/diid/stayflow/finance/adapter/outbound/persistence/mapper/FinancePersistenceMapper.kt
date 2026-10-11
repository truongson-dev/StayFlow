package com.diid.stayflow.finance.adapter.outbound.persistence.mapper

import com.diid.stayflow.finance.adapter.outbound.persistence.entity.CashEntryJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.entity.CashShiftJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.entity.DebtJpaEntity
import com.diid.stayflow.finance.adapter.outbound.persistence.entity.DebtSettlementJpaEntity
import com.diid.stayflow.finance.domain.model.CashCloseMethod
import com.diid.stayflow.finance.domain.model.CashDenominations
import com.diid.stayflow.finance.domain.model.CashDirection
import com.diid.stayflow.finance.domain.model.CashEntry
import com.diid.stayflow.finance.domain.model.CashEntryRef
import com.diid.stayflow.finance.domain.model.CashEntryStatus
import com.diid.stayflow.finance.domain.model.CashGroup
import com.diid.stayflow.finance.domain.model.CashIdempotency
import com.diid.stayflow.finance.domain.model.CashRefType
import com.diid.stayflow.finance.domain.model.CashShift
import com.diid.stayflow.finance.domain.model.CashShiftMode
import com.diid.stayflow.finance.domain.model.CashShiftStatus
import com.diid.stayflow.finance.domain.model.Debt
import com.diid.stayflow.finance.domain.model.DebtContact
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtSettlement
import com.diid.stayflow.finance.domain.model.DebtSource
import com.diid.stayflow.finance.domain.model.DebtStatus
import com.diid.stayflow.finance.domain.model.FinanceActorRef
import com.diid.stayflow.finance.domain.model.PaymentMethod
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.ObjectMapper

class FinancePersistenceMapper(
    private val json: ObjectMapper,
) {
    fun entity(shift: CashShift) =
        CashShiftJpaEntity(
            shift.id,
            shift.accommodationId,
            shift.businessDate,
            shift.sequence,
            shift.modeAtOpen.name,
            shift.status.name,
            shift.openingCash,
            shift.expectedCash,
            shift.countedCash,
            shift.variance,
            shift.countedDenominations?.let { json.writeValueAsString(it.counts.mapKeys { (value, _) -> value.toString() }) },
            shift.closeMethod?.name,
            shift.openNote,
            shift.handoverNote,
            shift.openedBy.type,
            shift.openedBy.id,
            shift.closedBy?.type,
            shift.closedBy?.id,
            shift.openedAt,
            shift.closedAt,
            shift.createdAt,
            shift.updatedAt,
        )

    fun domain(row: CashShiftJpaEntity) =
        CashShift.rehydrate(
            row.id,
            row.accommodationId,
            row.businessDate,
            row.sequence,
            CashShiftMode.valueOf(row.modeAtOpen),
            CashShiftStatus.valueOf(row.status),
            row.openingCash,
            row.expectedCash,
            row.countedCash,
            row.variance,
            row.countedDenominations?.let { CashDenominations.of(json.readValue(it, COUNTS)) },
            row.closeMethod?.let(CashCloseMethod::valueOf),
            row.openNote,
            row.handoverNote,
            FinanceActorRef(row.openedByActorType, row.openedByActorId),
            actor(row.closedByActorType, row.closedByActorId),
            row.openedAt,
            row.closedAt,
            row.createdAt,
            row.updatedAt,
        )

    fun entity(entry: CashEntry) =
        CashEntryJpaEntity(
            entry.id,
            entry.accommodationId,
            entry.shiftId,
            entry.businessDate,
            entry.direction.name,
            entry.group.name,
            entry.amount,
            entry.method.name,
            entry.ref?.type?.name,
            entry.ref?.id,
            entry.note,
            entry.status.name,
            entry.voidReason,
            entry.voidedAt,
            entry.voidedBy?.type,
            entry.voidedBy?.id,
            entry.voidOfId,
            entry.idempotency?.key,
            entry.idempotency?.fingerprint,
            entry.createdBy?.type,
            entry.createdBy?.id,
            entry.createdAt,
            entry.updatedAt,
        )

    fun domain(row: CashEntryJpaEntity) =
        CashEntry.rehydrate(
            row.id,
            row.accommodationId,
            row.cashShiftId,
            row.businessDate,
            CashDirection.valueOf(row.direction),
            CashGroup.valueOf(row.groupCode),
            row.amount,
            PaymentMethod.valueOf(row.method),
            row.refType?.let { CashEntryRef(CashRefType.valueOf(it), row.refId!!) },
            row.note,
            CashEntryStatus.valueOf(row.status),
            row.voidReason,
            row.voidedAt,
            actor(row.voidedByActorType, row.voidedByActorId),
            row.voidOfId,
            row.idempotencyKey?.let { CashIdempotency(it, row.requestFingerprint!!) },
            actor(row.createdByActorType, row.createdByActorId),
            row.createdAt,
            row.updatedAt,
        )

    fun entity(debt: Debt) =
        DebtJpaEntity(
            debt.id,
            debt.accommodationId,
            debt.code,
            debt.kind.name,
            debt.supplierId,
            debt.bookingId,
            debt.source?.type,
            debt.source?.id,
            debt.partyName,
            debt.contact.name,
            debt.contact.phone,
            debt.contact.email,
            debt.total,
            debt.settled,
            debt.dueDate,
            debt.status.name,
            debt.note,
            debt.version,
            debt.createdBy?.type,
            debt.createdBy?.id,
            debt.createdAt,
            debt.updatedAt,
            debt.personalContact,
        )

    fun domain(row: DebtJpaEntity) =
        Debt.rehydrate(
            row.id,
            row.accommodationId,
            row.code,
            DebtKind.valueOf(row.kind),
            row.supplierId,
            row.bookingId,
            row.sourceType?.let { DebtSource(it, row.sourceId!!) },
            row.partyName,
            DebtContact(row.contactName, row.contactPhone, row.contactEmail),
            row.total,
            row.settled,
            row.dueDate,
            DebtStatus.valueOf(row.status),
            row.note,
            row.version,
            actor(row.createdByActorType, row.createdByActorId),
            row.createdAt,
            row.updatedAt,
            row.personalContact,
        )

    fun entity(settlement: DebtSettlement) =
        DebtSettlementJpaEntity(
            settlement.id,
            settlement.accommodationId,
            settlement.debtId,
            settlement.amount,
            settlement.method.name,
            settlement.cashEntryId,
            settlement.reference,
            settlement.note,
            settlement.idempotency.key,
            settlement.idempotency.fingerprint,
            settlement.createdBy.type,
            settlement.createdBy.id,
            settlement.createdAt,
        )

    fun domain(row: DebtSettlementJpaEntity) =
        DebtSettlement.rehydrate(
            row.id,
            row.accommodationId,
            row.debtId,
            row.amount,
            PaymentMethod.valueOf(row.method),
            row.cashEntryId,
            row.reference,
            row.note,
            CashIdempotency(row.idempotencyKey, row.requestFingerprint),
            FinanceActorRef(row.createdByActorType, row.createdByActorId),
            row.createdAt,
        )

    private fun actor(
        type: String?,
        id: String?,
    ) = if (type != null && id != null) FinanceActorRef(type, id) else null

    private companion object {
        val COUNTS = object : TypeReference<Map<String, Int>>() {}
    }
}
