package com.diid.stayflow.configuration.adapter.inbound.web

import com.diid.stayflow.configuration.adapter.inbound.web.mapper.toAppUpdateResponse
import com.diid.stayflow.configuration.adapter.inbound.web.request.PublishAppReleaseRequest
import com.diid.stayflow.configuration.adapter.inbound.web.request.SaveAppUpdatePolicyRequest
import com.diid.stayflow.configuration.adapter.inbound.web.response.PublicAppUpdateResponse
import com.diid.stayflow.configuration.application.command.PublishAppReleaseCommand
import com.diid.stayflow.configuration.application.command.SaveAppUpdatePolicyCommand
import com.diid.stayflow.configuration.application.port.inbound.AppUpdatePolicyUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationIdentity
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/configuration/app-updates")
class AppUpdatePolicyController(
    private val policies: AppUpdatePolicyUseCase,
    private val identity: ConfigurationIdentity,
) {
    @GetMapping("/public/{platform}")
    fun published(
        @PathVariable platform: String,
    ): ResponseEntity<PublicAppUpdateResponse> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .body(PublicAppUpdateResponse(policies.published(platform)?.toAppUpdateResponse()))

    @GetMapping
    fun list() = policies.list(identity.current()).map { it.toAppUpdateResponse() }

    @PutMapping("/{platform}")
    fun save(
        @PathVariable platform: String,
        @Valid @RequestBody request: SaveAppUpdatePolicyRequest,
    ) = policies
        .save(
            SaveAppUpdatePolicyCommand(
                identity.current(),
                platform,
                request.version,
                request.build,
                request.notes,
                request.published,
                request.expectedRevision,
            ),
        ).toAppUpdateResponse()

    /** The release pipeline's machine publication; the use case verifies its Bearer token, not a user session. */
    @PutMapping("/releases/{platform}")
    fun publishRelease(
        @PathVariable platform: String,
        @RequestHeader("Authorization", required = false) authorization: String?,
        @Valid @RequestBody request: PublishAppReleaseRequest,
    ) = policies
        .publishRelease(
            PublishAppReleaseCommand(bearerToken(authorization), platform, request.version, request.build, request.url),
        ).toAppUpdateResponse()

    /** The Bearer scheme is case-insensitive (RFC 9110). */
    private fun bearerToken(authorization: String?) =
        authorization?.takeIf { it.regionMatches(0, "Bearer ", 0, 7, ignoreCase = true) }?.substring(7)
}
