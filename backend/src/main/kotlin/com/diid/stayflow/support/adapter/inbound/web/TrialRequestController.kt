package com.diid.stayflow.support.adapter.inbound.web

import com.diid.stayflow.support.adapter.inbound.web.mapper.TrialRequestWebMapper
import com.diid.stayflow.support.adapter.inbound.web.request.SubmitTrialRequestRequest
import com.diid.stayflow.support.adapter.inbound.web.request.TrialRequestStatusRequest
import com.diid.stayflow.support.application.command.ChangeTrialRequestStatusCommand
import com.diid.stayflow.support.application.command.ClaimTrialRequestCommand
import com.diid.stayflow.support.application.command.ReleaseTrialRequestCommand
import com.diid.stayflow.support.application.command.SubmitTrialRequestCommand
import com.diid.stayflow.support.application.port.inbound.ChangeTrialRequestStatusUseCase
import com.diid.stayflow.support.application.port.inbound.ClaimTrialRequestUseCase
import com.diid.stayflow.support.application.port.inbound.ListTrialRequestsUseCase
import com.diid.stayflow.support.application.port.inbound.ReleaseTrialRequestUseCase
import com.diid.stayflow.support.application.port.inbound.SubmitTrialRequestUseCase
import com.diid.stayflow.support.application.query.ListTrialRequestsQuery
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.Locale

@RestController
@RequestMapping("/api/support/trial-requests")
class TrialRequestController(
    private val submit: SubmitTrialRequestUseCase,
    private val list: ListTrialRequestsUseCase,
    private val claim: ClaimTrialRequestUseCase,
    private val status: ChangeTrialRequestStatusUseCase,
    private val release: ReleaseTrialRequestUseCase,
    private val mapper: TrialRequestWebMapper,
) {
    /**
     * Public website form; the security chain permits this POST without a token.
     * The website sends its language as Accept-Language; the locale resolver narrows it to vi, en or ko.
     */
    @PostMapping
    fun submit(
        @Valid @RequestBody input: SubmitTrialRequestRequest,
        locale: Locale,
    ) = ResponseEntity
        .status(HttpStatus.CREATED)
        .cacheControl(CacheControl.noStore())
        .body(
            mapper.submitted(
                submit.execute(
                    SubmitTrialRequestCommand(
                        input.fullName,
                        input.phone,
                        input.email,
                        input.need,
                        input.note,
                        input.captchaToken,
                        locale.language,
                    ),
                ),
            ),
        )

    @GetMapping fun list(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) status: String?,
        @RequestParam(required = false) search: String?,
        @RequestParam(required = false) from: java.time.Instant?,
        @RequestParam(required = false) to: java.time.Instant?,
        @RequestParam(defaultValue = "false") mine: Boolean,
    ) = mapper.requests(list.execute(ListTrialRequestsQuery(page, size, status, search, from, to, mine)))

    @PostMapping("/{id}/claim")
    fun claim(
        @PathVariable id: String,
    ) = mapper.request(claim.execute(ClaimTrialRequestCommand(id)))

    @PutMapping("/{id}/status")
    fun status(
        @PathVariable id: String,
        @Valid @RequestBody input: TrialRequestStatusRequest,
    ) = mapper.request(status.execute(ChangeTrialRequestStatusCommand(id, input.status, input.cancelReason, input.cancelNote)))

    @PutMapping("/{id}/release")
    fun release(
        @PathVariable id: String,
    ) = mapper.request(release.execute(ReleaseTrialRequestCommand(id)))
}
