package com.diid.stayflow.booking.adapter.outbound.configuration

import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import java.net.URI
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

/** No image rendering or link-exchange storage: the QR content is ordinary response data. */
class ConfiguredGuestEntryLinks(
    private val appUrl: String,
) : GuestEntryLinks {
    init {
        val uri = URI(appUrl)
        require(uri.scheme in setOf("https", "http") && !uri.host.isNullOrBlank() && uri.userInfo == null && uri.fragment == null)
    }

    override fun access(accessToken: String): String = "$appUrl#access_token=$accessToken"

    override fun declaration(accommodationId: String): String {
        val app = URI(appUrl)
        val parameter = "accommodation=" + URLEncoder.encode(accommodationId, StandardCharsets.UTF_8)
        val query = app.rawQuery?.takeIf { it.isNotEmpty() }?.let { "$it&$parameter" } ?: parameter
        return "${app.scheme}://${app.rawAuthority}${app.rawPath.orEmpty().trimEnd('/')}/checkin?$query"
    }
}
