package com.diid.stayflow.authentication.adapter.inbound.web

import com.diid.stayflow.authentication.adapter.inbound.web.mapper.IdentityWebMapper
import com.diid.stayflow.authentication.adapter.inbound.web.security.GuestDeviceCookiePolicy
import com.diid.stayflow.authentication.application.command.AdoptGuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.command.GuestDeviceSessionCommand
import com.diid.stayflow.authentication.application.port.inbound.AdoptGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.AuthenticateGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.application.port.inbound.RevokeGuestDeviceSessionUseCase
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping(GuestDeviceCookiePolicy.PATH)
class GuestDeviceSessionController(
    private val adopt: AdoptGuestDeviceSessionUseCase,
    private val authenticate: AuthenticateGuestDeviceSessionUseCase,
    private val revoke: RevokeGuestDeviceSessionUseCase,
    private val cookies: GuestDeviceCookiePolicy,
    private val mapper: IdentityWebMapper,
) {
    @PostMapping
    fun adopt(request: HttpServletRequest): ResponseEntity<*> {
        if (!cookies.allowed(request)) return denied()
        val bearer =
            request.getHeader("Authorization")?.takeIf { it.startsWith("Bearer ") }?.removePrefix("Bearer ")
                ?: throw IdentityAuthenticationException()
        val result = adopt.execute(AdoptGuestDeviceSessionCommand(bearer, cookies.origin, cookies.token(request)))
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore())
            .header(HttpHeaders.SET_COOKIE, cookies.cookie(result.deviceToken))
            .body(mapper.toResponse(result.identity))
    }

    @GetMapping
    fun restore(request: HttpServletRequest): ResponseEntity<*> {
        if (!cookies.allowed(request) || request.getHeader("Authorization") != null) return denied()
        return try {
            val identity = authenticate.execute(GuestDeviceSessionCommand(cookies.token(request), cookies.origin))
            ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(mapper.toResponse(identity))
        } catch (failure: IdentityAuthenticationException) {
            val ended = failure.code == IdentityAuthenticationException.STAY_ENDED
            // A stale restore response in another tab must never erase a newly adopted device cookie.
            ResponseEntity
                .status(401)
                .cacheControl(CacheControl.noStore())
                .body(
                    mapOf(
                        "code" to if (ended) failure.code else "AUTHENTICATION_FAILED",
                        "message" to if (ended) "The stay has ended" else "Authentication failed",
                    ),
                )
        }
    }

    /** Device only, even after checkout or expiry; no valid stay is required to remove a device credential. */
    @DeleteMapping
    fun revoke(request: HttpServletRequest): ResponseEntity<*> {
        if (!cookies.allowed(request)) return denied()
        revoke.execute(GuestDeviceSessionCommand(cookies.token(request), cookies.origin))
        return ResponseEntity
            .noContent()
            .cacheControl(
                CacheControl.noStore(),
            ).header(HttpHeaders.SET_COOKIE, cookies.clearCookie())
            .build<Void>()
    }

    private fun denied() =
        ResponseEntity.status(403).cacheControl(CacheControl.noStore()).body(
            mapOf(
                "code" to "PERMISSION_DENIED",
                "message" to "Guest browser request was refused",
            ),
        )
}
