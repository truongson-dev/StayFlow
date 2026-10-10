package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.request.ResolveConsoleAccountsRequest
import com.diid.stayflow.authentication.adapter.inbound.web.response.ConsoleAccountsResponse
import com.diid.stayflow.authentication.adapter.inbound.web.response.ConsoleRoleResponse
import com.diid.stayflow.authentication.application.command.ResolveConsoleAccountsCommand
import com.diid.stayflow.authentication.application.port.inbound.ResolveConsoleAccountsUseCase
import jakarta.validation.Valid
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

@RestController
class ConsoleAccountsController(
    private val resolve: ResolveConsoleAccountsUseCase,
) {
    @PostMapping("/api/authentication/console/accounts/resolve")
    fun resolve(
        @Valid @RequestBody request: ResolveConsoleAccountsRequest,
    ): ConsoleAccountsResponse {
        val result = resolve.execute(ResolveConsoleAccountsCommand(request.email, request.password))
        return ConsoleAccountsResponse(
            result.roles.map {
                ConsoleRoleResponse(it.type, it.hotelName, it.otherHotelCount, it.agencyName, it.staffRoleCodes)
            },
        )
    }
}
