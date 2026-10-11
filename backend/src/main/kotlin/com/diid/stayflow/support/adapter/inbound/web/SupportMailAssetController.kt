package com.diid.stayflow.support.adapter.inbound.web

import org.springframework.core.io.ClassPathResource
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Duration

/**
 * Images the Support mails (trial request and hotel ticket) load from the internet, so they need no attachment. Public: a mail
 * client fetches them without any StayFlow session, and the security chain permits these GETs. `mail.logo-url` points
 * here, and the mail finds the icons beside the logo.
 */
@RestController
@RequestMapping("/api/support/mail")
class SupportMailAssetController {
    @GetMapping("/stayflow-logo.png")
    fun logo(): ResponseEntity<ByteArray> =
        ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
            .contentType(MediaType.IMAGE_PNG)
            .body(LOGO)

    @GetMapping("/icon-{name}.png")
    fun icon(
        @PathVariable name: String,
    ): ResponseEntity<ByteArray> {
        val icon = ICONS[name] ?: return ResponseEntity.notFound().build()
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
            .contentType(MediaType.IMAGE_PNG)
            .body(icon)
    }

    private companion object {
        // The website logo scaled to 120 px, three times its size in the mail; read once so a missing file fails at startup.
        val LOGO: ByteArray = ClassPathResource("support/mail/stayflow-logo.png").contentAsByteArray

        // Lucide icons (ISC) in the brand colour at 60 px, three times their size in the mail; only these names are served.
        val ICONS: Map<String, ByteArray> =
            listOf("code", "reason").associateWith { ClassPathResource("support/mail/icon-$it.png").contentAsByteArray }
    }
}
