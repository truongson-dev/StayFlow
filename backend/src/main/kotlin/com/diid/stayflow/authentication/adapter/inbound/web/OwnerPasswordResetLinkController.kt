package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.request.ResetPasswordByLinkRequest
import com.diid.stayflow.authentication.application.command.ResetPasswordByLinkCommand
import com.diid.stayflow.authentication.application.port.inbound.RequestOwnerPasswordResetLinkUseCase
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordByLinkUseCase
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

@RestController
class OwnerPasswordResetLinkController(
    private val request: RequestOwnerPasswordResetLinkUseCase,
    private val reset: ResetPasswordByLinkUseCase,
) {
    @PostMapping("/api/authentication/owners/{ownerId}/password-reset-link")
    fun request(
        @PathVariable ownerId: String,
    ): ResponseEntity<Void> {
        request.execute(ownerId)
        return ResponseEntity.status(HttpStatus.ACCEPTED).header("Cache-Control", "no-store").build()
    }

    @PostMapping("/api/authentication/reset-password-by-link")
    fun reset(
        @Valid @RequestBody input: ResetPasswordByLinkRequest,
    ): ResponseEntity<Void> {
        reset.execute(ResetPasswordByLinkCommand(input.token, input.password))
        return ResponseEntity.noContent().header("Cache-Control", "no-store").build()
    }
}
