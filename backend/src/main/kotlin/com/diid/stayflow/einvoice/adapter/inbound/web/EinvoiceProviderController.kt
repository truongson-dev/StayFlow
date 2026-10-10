package com.diid.stayflow.einvoice.adapter.inbound.web

import com.diid.stayflow.einvoice.adapter.inbound.web.mapper.command
import com.diid.stayflow.einvoice.adapter.inbound.web.mapper.response
import com.diid.stayflow.einvoice.adapter.inbound.web.request.ProviderConfigRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.response.ProviderChallengeResponse
import com.diid.stayflow.einvoice.adapter.inbound.web.response.ProviderConfigResponse
import com.diid.stayflow.einvoice.application.command.VerifiedConnectionTestCommand
import com.diid.stayflow.einvoice.application.command.VerifiedProviderConfigCommand
import com.diid.stayflow.einvoice.application.port.inbound.ReadProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.inbound.RequestProviderConfigChallengeUseCase
import com.diid.stayflow.einvoice.application.port.inbound.SaveProviderConfigUseCase
import com.diid.stayflow.einvoice.application.port.inbound.TestProviderConnectionUseCase
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.domain.exception.invalidField
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * MISA connection (`einvoice.provider.manage`). A change first requests a one-time code bound to the exact body,
 * then repeats the body with `challengeId` and `code`. Responses never carry the credentials.
 */
@RestController
@RequestMapping("/api/einvoice/accommodations/{accommodationId}/provider")
class EinvoiceProviderController(
    private val read: ReadProviderConfigUseCase,
    private val saveChallenge: RequestProviderConfigChallengeUseCase,
    private val save: SaveProviderConfigUseCase,
    private val test: TestProviderConnectionUseCase,
) {
    /** 204 when the accommodation has no MISA connection yet. */
    @GetMapping
    fun read(
        @PathVariable accommodationId: String,
    ): ResponseEntity<ProviderConfigResponse> =
        read.execute(AccommodationEinvoiceQuery(accommodationId))?.let { ResponseEntity.ok(it.response()) }
            ?: ResponseEntity.noContent().build()

    @PostMapping("/challenge")
    fun saveChallenge(
        @PathVariable accommodationId: String,
        @RequestBody request: ProviderConfigRequest,
    ): ProviderChallengeResponse {
        if (request.challengeId != null) invalidField("challengeId", "Unknown field challengeId")
        if (request.code != null) invalidField("code", "Unknown field code")
        return ProviderChallengeResponse(saveChallenge.execute(request.command(accommodationId)).challengeId)
    }

    @PutMapping
    fun save(
        @PathVariable accommodationId: String,
        @RequestBody request: ProviderConfigRequest,
    ) = save
        .execute(
            VerifiedProviderConfigCommand(
                request.command(accommodationId),
                request.challengeId ?: invalidField("challengeId", "challengeId is required"),
                request.code ?: invalidField("code", "code is required"),
            ),
        ).response()

    @PostMapping("/connection-test")
    fun test(
        @PathVariable accommodationId: String,
    ) = test.execute(VerifiedConnectionTestCommand(accommodationId, "", "")).response()
}
