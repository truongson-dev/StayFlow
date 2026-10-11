package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.request.ChangeOwnerAccountStatusRequest
import com.diid.stayflow.authentication.adapter.inbound.web.response.OwnerAccountStatusResponse
import com.diid.stayflow.authentication.application.command.ChangeOwnerAccountStatusCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeOwnerAccountStatusUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadOwnerAccountStatusUseCase
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

@RestController
class OwnerAccountStatusController(
    private val read: ReadOwnerAccountStatusUseCase,
    private val change: ChangeOwnerAccountStatusUseCase,
) {
    @GetMapping("/api/authentication/owners/{ownerId}/status")
    fun read(
        @PathVariable ownerId: String,
    ): ResponseEntity<OwnerAccountStatusResponse> {
        val result = read.execute(ownerId)
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(OwnerAccountStatusResponse(result.ownerId, result.active))
    }

    @PutMapping("/api/authentication/owners/{ownerId}/status")
    fun change(
        @PathVariable ownerId: String,
        @Valid @RequestBody input: ChangeOwnerAccountStatusRequest,
    ): ResponseEntity<Void> {
        change.execute(ChangeOwnerAccountStatusCommand(ownerId, requireNotNull(input.active)))
        return ResponseEntity.noContent().header("Cache-Control", "no-store").build()
    }
}
