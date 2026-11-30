package com.diid.stayflow.authentication.adapter.inbound.web

import org.springframework.core.io.ClassPathResource
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Duration

/**
 * Images the verification mails load from the internet, so they need no attachment. Public: a mail client fetches
 * them without any StayFlow session, and the security chain permits this GET. `authentication.email.logo-url` points here.
 */
@RestController
@RequestMapping("/api/authentication/mail")
class VerificationMailAssetController {
    @GetMapping("/stayflow-logo.png")
    fun logo(): ResponseEntity<ByteArray> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
            .contentType(MediaType.IMAGE_PNG)
            .body(LOGO)

    private companion object {
        // The website logo scaled to 120 px, about three times its size in the mail; read once so a missing file fails at startup.
        val LOGO: ByteArray = ClassPathResource("authentication/mail/stayflow-logo.png").contentAsByteArray
    }
}
