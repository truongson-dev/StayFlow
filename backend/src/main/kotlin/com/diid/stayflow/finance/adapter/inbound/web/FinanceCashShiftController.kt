package com.diid.stayflow.finance.adapter.inbound.web

import com.diid.stayflow.finance.adapter.inbound.web.mapper.response
import com.diid.stayflow.finance.adapter.inbound.web.request.CloseCashShiftRequest
import com.diid.stayflow.finance.adapter.inbound.web.request.OpenCashShiftRequest
import com.diid.stayflow.finance.application.command.CloseCashShiftCommand
import com.diid.stayflow.finance.application.command.OpenCashShiftCommand
import com.diid.stayflow.finance.application.port.inbound.CloseCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ListCashShiftsUseCase
import com.diid.stayflow.finance.application.port.inbound.OpenCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftClosersOnDutyUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadCurrentCashShiftUseCase
import com.diid.stayflow.finance.application.query.CashShiftQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListCashShiftsQuery
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

@RestController
@RequestMapping("/api/finance/accommodations/{accommodationId}/cash-shifts")
class FinanceCashShiftController(
    private val list: ListCashShiftsUseCase,
    private val current: ReadCurrentCashShiftUseCase,
    private val closers: ReadCashShiftClosersOnDutyUseCase,
    private val read: ReadCashShiftUseCase,
    private val open: OpenCashShiftUseCase,
    private val close: CloseCashShiftUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) status: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListCashShiftsQuery(accommodationId, status, from, to, page, size)).response { it.response() }

    @GetMapping("/current")
    fun current(
        @PathVariable accommodationId: String,
    ) = current.execute(FinanceScopeQuery(accommodationId)).response()

    @GetMapping("/closers-on-duty")
    fun closers(
        @PathVariable accommodationId: String,
    ) = closers.execute(FinanceScopeQuery(accommodationId)).map { it.response() }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(CashShiftQuery(accommodationId, id)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun open(
        @PathVariable accommodationId: String,
        @RequestBody request: OpenCashShiftRequest,
    ) = open.execute(OpenCashShiftCommand(accommodationId, request.openingCash, request.note)).response()

    @PostMapping("/{id}/close")
    fun close(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: CloseCashShiftRequest,
    ) = close
        .execute(CloseCashShiftCommand(accommodationId, id, request.closeMethod, request.countedDenominations, request.handoverNote))
        .response()
}
