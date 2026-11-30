package com.diid.stayflow.finance.adapter.inbound.web.request

import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.LocalDate

@JsonDeserialize(using = OpenCashShiftRequestDeserializer::class)
data class OpenCashShiftRequest(
    val openingCash: Long,
    val note: String?,
)

@JsonDeserialize(using = CloseCashShiftRequestDeserializer::class)
data class CloseCashShiftRequest(
    val closeMethod: String,
    val countedDenominations: Map<String, Int>?,
    val handoverNote: String?,
)

@JsonDeserialize(using = CreateCashEntryRequestDeserializer::class)
data class CreateCashEntryRequest(
    val direction: String,
    val group: String,
    val amount: Long,
    val method: String,
    val note: String?,
    val taskId: String?,
)

@JsonDeserialize(using = VoidCashEntryRequestDeserializer::class)
data class VoidCashEntryRequest(
    val reason: String?,
)

@JsonDeserialize(using = CreateDebtRequestDeserializer::class)
data class CreateDebtRequest(
    val kind: String,
    val partyName: String?,
    val supplierId: String?,
    val total: Long,
    val dueDate: LocalDate?,
    val note: String?,
    val contactName: String?,
    val contactPhone: String?,
    val contactEmail: String?,
)

/**
 * `dueDate` / `note` / `contactName` / `contactPhone` / `contactEmail`: absent keeps, `null` clears; the `...Sent`
 * flags record presence.
 */
@JsonDeserialize(using = UpdateDebtRequestDeserializer::class)
data class UpdateDebtRequest(
    val version: Long,
    val partyName: String?,
    val total: Long?,
    val dueDateSent: Boolean,
    val dueDate: LocalDate?,
    val noteSent: Boolean,
    val note: String?,
    val contactNameSent: Boolean,
    val contactName: String?,
    val contactPhoneSent: Boolean,
    val contactPhone: String?,
    val contactEmailSent: Boolean,
    val contactEmail: String?,
)

@JsonDeserialize(using = VoidDebtRequestDeserializer::class)
data class VoidDebtRequest(
    val version: Long?,
)

@JsonDeserialize(using = SettleDebtRequestDeserializer::class)
data class SettleDebtRequest(
    val amount: Long,
    val method: String,
    val reference: String?,
    val note: String?,
)
