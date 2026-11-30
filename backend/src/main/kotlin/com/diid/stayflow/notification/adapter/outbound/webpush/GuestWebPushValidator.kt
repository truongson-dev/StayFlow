package com.diid.stayflow.notification.adapter.outbound.webpush

import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import java.math.BigInteger
import java.net.InetAddress
import java.net.URI
import java.security.AlgorithmParameters
import java.security.spec.ECFieldFp
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.util.Base64

class GuestWebPushValidator(
    private val resolve: (String) -> Array<InetAddress> = InetAddress::getAllByName,
) {
    fun validate(subscription: GuestWebPushSubscription) {
        endpoint(subscription.endpoint)
        require(subscription.p256dh.length in 86..88 && subscription.auth.length in 22..24) { "Invalid push keys" }
        val publicKey = decode(subscription.p256dh)
        val auth = decode(subscription.auth)
        require(publicKey.size == 65 && publicKey[0] == 4.toByte() && auth.size == 16) { "Invalid push keys" }
        val parameters =
            AlgorithmParameters
                .getInstance("EC")
                .apply { init(ECGenParameterSpec("secp256r1")) }
                .getParameterSpec(ECParameterSpec::class.java)
        val p = (parameters.curve.field as ECFieldFp).p
        val x = BigInteger(1, publicKey.copyOfRange(1, 33))
        val y = BigInteger(1, publicKey.copyOfRange(33, 65))
        require(
            x < p && y < p && y.pow(2).mod(p) ==
                (x.pow(3) + parameters.curve.a * x + parameters.curve.b).mod(p),
        ) { "Invalid push keys" }
    }

    fun endpoint(value: String): URI {
        require(value.length in 1..2048) { "Invalid push endpoint" }
        val uri =
            try {
                URI(value)
            } catch (_: Exception) {
                throw IllegalArgumentException("Invalid push endpoint")
            }
        require(
            uri.scheme == "https" && uri.port in setOf(-1, 443) && uri.rawUserInfo == null &&
                uri.rawFragment == null && uri.host in HOSTS && !uri.rawPath.isNullOrBlank() && uri.rawPath != "/",
        ) {
            "Invalid push endpoint"
        }
        val addresses = resolve(uri.host)
        require(addresses.isNotEmpty() && addresses.all(::isPublic)) { "Invalid push endpoint address" }
        return uri
    }

    private fun decode(value: String): ByteArray =
        try {
            Base64.getUrlDecoder().decode(value)
        } catch (_: IllegalArgumentException) {
            throw IllegalArgumentException("Invalid push keys")
        }

    private fun isPublic(address: InetAddress): Boolean {
        if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress ||
            address.isSiteLocalAddress || address.isMulticastAddress
        ) {
            return false
        }
        val b = address.address.map { it.toInt() and 255 }
        if (b.size == 16) return b[0] in 0x20..0x3f // Global unicast only; excludes ULA and mapped IPv4.
        return b[0] != 0 && b[0] < 224 && !(b[0] == 100 && b[1] in 64..127) &&
            !(b[0] == 192 && b[1] == 0) && !(b[0] == 198 && b[1] in 18..19)
    }

    companion object {
        private val HOSTS = setOf("fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com")
    }
}
