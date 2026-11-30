package com.diid.stayflow.finance.adapter.inbound.web

import com.diid.stayflow.finance.adapter.inbound.web.mapper.response
import com.diid.stayflow.finance.adapter.inbound.web.request.CreateCashEntryRequest
import com.diid.stayflow.finance.adapter.inbound.web.request.VoidCashEntryRequest
import com.diid.stayflow.finance.adapter.inbound.web.response.CashBusinessDateResponse
import com.diid.stayflow.finance.application.command.CreateCashEntryCommand
import com.diid.stayflow.finance.application.command.VoidCashEntryCommand
import com.diid.stayflow.finance.application.port.inbound.CreateCashEntryUseCase
import com.diid.stayflow.finance.application.port.inbound.ListCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashBusinessDateUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.VoidCashEntryUseCase
import com.diid.stayflow.finance.application.query.CashSummaryQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListCashEntriesQuery
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

@RestController
@RequestMapping("/api/finance/accommodations/{accommodationId}/cash-entries")
class FinanceCashEntryController(
    private val list: ListCashEntriesUseCase,
    private val summary: SummarizeCashEntriesUseCase,
    private val create: CreateCashEntryUseCase,
    private val void: VoidCashEntryUseCase,
    private val businessDate: ReadCashBusinessDateUseCase,
) {
    @GetMapping("/business-date")
    fun businessDate(
        @PathVariable accommodationId: String,
    ) = CashBusinessDateResponse(businessDate.execute(FinanceScopeQuery(accommodationId)))

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) direction: String?,
        @RequestParam(required = false) group: String?,
        @RequestParam(required = false) method: String?,
        @RequestParam(required = false) shiftId: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list
        .execute(ListCashEntriesQuery(accommodationId, direction, group, method, shiftId, from, to, page, size))
        .response { it.response() }

    @GetMapping("/summary")
    fun summary(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(required = false) direction: String?,
        @RequestParam(required = false) group: String?,
        @RequestParam(required = false) method: String?,
        @RequestParam(required = false) shiftId: String?,
    ) = summary.execute(CashSummaryQuery(accommodationId, from, to, direction, group, method, shiftId)).response()

    /** A replay with the same `Idempotency-Key` and body returns the stored line. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestHeader("Idempotency-Key") idempotencyKey: String,
        @RequestBody request: CreateCashEntryRequest,
    ) = create
        .execute(
            CreateCashEntryCommand(
                accommodationId,
                idempotencyKey,
                request.direction,
                request.group,
                request.amount,
                request.method,
                request.note,
                request.taskId,
            ),
        ).response()

    @PostMapping("/{id}/void")
    fun void(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: VoidCashEntryRequest,
    ) = void.execute(VoidCashEntryCommand(accommodationId, id, request.reason)).response()
}
