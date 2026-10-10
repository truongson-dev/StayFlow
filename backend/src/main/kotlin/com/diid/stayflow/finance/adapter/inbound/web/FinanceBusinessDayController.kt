package com.diid.stayflow.finance.adapter.inbound.web

import com.diid.stayflow.finance.adapter.inbound.web.mapper.response
import com.diid.stayflow.finance.application.command.CloseBusinessDayCommand
import com.diid.stayflow.finance.application.port.inbound.CloseBusinessDayUseCase
import com.diid.stayflow.finance.application.port.inbound.ListBusinessDayHistoryUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadBusinessDayChecklistUseCase
import com.diid.stayflow.finance.application.port.inbound.ReadClosedBusinessDayUseCase
import com.diid.stayflow.finance.application.query.BusinessDayHistoryQuery
import com.diid.stayflow.finance.application.query.ClosedBusinessDayQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

@RestController
@RequestMapping("/api/finance/accommodations/{accommodationId}/business-days")
class FinanceBusinessDayController(
    private val checklist: ReadBusinessDayChecklistUseCase,
    private val close: CloseBusinessDayUseCase,
    private val history: ListBusinessDayHistoryUseCase,
    private val closed: ReadClosedBusinessDayUseCase,
) {
    @GetMapping
    fun history(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) before: LocalDate?,
        @RequestParam(defaultValue = "20") size: Int,
    ) = history.execute(BusinessDayHistoryQuery(accommodationId, before, size)).response()

    @GetMapping("/{date}")
    fun closed(
        @PathVariable accommodationId: String,
        @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
    ) = closed.execute(ClosedBusinessDayQuery(accommodationId, date)).response()

    @GetMapping("/current")
    fun current(
        @PathVariable accommodationId: String,
    ) = checklist.execute(FinanceScopeQuery(accommodationId)).response()

    // Optional native mobile fields are query parameters; Expo may send a NUL byte on a bodyless POST.
    @PostMapping("/{date}/close")
    fun close(
        @PathVariable accommodationId: String,
        @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
        @RequestParam(required = false) note: String?,
    ) = close.execute(CloseBusinessDayCommand(accommodationId, date, note)).response()
}
