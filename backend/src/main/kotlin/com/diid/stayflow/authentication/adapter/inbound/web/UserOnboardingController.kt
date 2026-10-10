package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.response.UserOnboardingResponse
import com.diid.stayflow.authentication.application.port.inbound.UserOnboardingUseCase
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/authentication/me/onboarding")
class UserOnboardingController(
    private val onboarding: UserOnboardingUseCase,
) {
    @GetMapping("/{platform}")
    fun read(
        @PathVariable platform: String,
    ): ResponseEntity<UserOnboardingResponse> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(UserOnboardingResponse(onboarding.seen(platform)))

    @PutMapping("/{platform}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun finish(
        @PathVariable platform: String,
        @RequestParam outcome: String,
    ) = onboarding.finish(platform, outcome)
}
