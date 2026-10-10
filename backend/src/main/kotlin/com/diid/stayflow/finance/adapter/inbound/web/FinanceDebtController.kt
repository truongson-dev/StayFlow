package com.diid.stayflow.finance.adapter.inbound.web

import com.diid.stayflow.finance.adapter.inbound.web.mapper.response
import com.diid.stayflow.finance.adapter.inbound.web.request.CreateDebtRequest
import com.diid.stayflow.finance.adapter.inbound.web.request.SettleDebtRequest
import com.diid.stayflow.finance.adapter.inbound.web.request.UpdateDebtRequest
import com.diid.stayflow.finance.adapter.inbound.web.request.VoidDebtRequest
import com.diid.stayflow.finance.application.command.CreateDebtCommand
import com.diid.stayflow.finance.application.command.FieldUpdate
import com.diid.stayflow.finance.application.command.SettleDebtCommand
import com.diid.stayflow.finance.application.command.UpdateDebtCommand
import com.diid.stayflow.finance.application.command.VoidDebtCommand
import com.diid.stayflow.finance.application.port.inbound.CreateDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.ListDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.SettleDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.UpdateDebtUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidDebtUseCase
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListDebtsQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/finance/accommodations/{accommodationId}/debts")
class FinanceDebtController(
    private val list: ListDebtsUseCase,
    private val summary: SummarizeDebtsUseCase,
    private val create: CreateDebtUseCase,
    private val update: UpdateDebtUseCase,
    private val void: VoidDebtUseCase,
    private val settle: SettleDebtUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) kind: String?,
        @RequestParam(required = false) status: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListDebtsQuery(accommodationId, kind, status, page, size)).response { it.response() }

    @GetMapping("/summary")
    fun summary(
        @PathVariable accommodationId: String,
    ) = summary.execute(FinanceScopeQuery(accommodationId)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateDebtRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
    ) = create
        .execute(
            CreateDebtCommand(
                accommodationId,
                request.kind,
                request.partyName,
                request.supplierId,
                request.total,
                request.dueDate,
                request.note,
                idempotencyKey,
                request.contactName,
                request.contactPhone,
                request.contactEmail,
            ),
        ).response()

    /** Absent `dueDate`, `note` and `contact*` keep the stored value; an explicit `null` clears it. */
    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateDebtRequest,
    ) = update
        .execute(
            UpdateDebtCommand(
                accommodationId,
                id,
                request.version,
                request.partyName,
                request.total,
                if (request.dueDateSent) FieldUpdate(request.dueDate) else null,
                if (request.noteSent) FieldUpdate(request.note) else null,
                if (request.contactNameSent) FieldUpdate(request.contactName) else null,
                if (request.contactPhoneSent) FieldUpdate(request.contactPhone) else null,
                if (request.contactEmailSent) FieldUpdate(request.contactEmail) else null,
            ),
        ).response()

    /** The body is optional; a `version` makes the void conditional on the caller's copy. */
    @PostMapping("/{id}/void")
    fun void(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody(required = false) request: VoidDebtRequest?,
    ) = void.execute(VoidDebtCommand(accommodationId, id, request?.version)).response()

    @PostMapping("/{id}/settlements")
    @ResponseStatus(HttpStatus.CREATED)
    fun settle(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody request: SettleDebtRequest,
    ) = settle
        .execute(
            SettleDebtCommand(
                accommodationId,
                id,
                idempotencyKey,
                request.amount,
                request.method,
                request.reference,
                request.note,
            ),
        ).response()
}
