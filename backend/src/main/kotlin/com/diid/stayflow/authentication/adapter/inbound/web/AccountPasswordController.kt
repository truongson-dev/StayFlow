package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.request.ChangeAccountPasswordRequest
import com.diid.stayflow.authentication.application.command.ChangeAccountPasswordCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeAccountPasswordUseCase
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/authentication/password")
class AccountPasswordController(
    private val change: ChangeAccountPasswordUseCase,
) {
    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun change(
        @Valid @RequestBody input: ChangeAccountPasswordRequest,
    ) = change.execute(ChangeAccountPasswordCommand(input.currentPassword, input.newPassword))
}
