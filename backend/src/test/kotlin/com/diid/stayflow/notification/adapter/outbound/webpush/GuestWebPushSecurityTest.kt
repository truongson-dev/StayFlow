package com.diid.stayflow.notification.adapter.outbound.webpush

import com.diid.stayflow.notification.adapter.outbound.security.AesGcmGuestWebPushSecrets
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushBinding
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushDeliveryResult
import com.diid.stayflow.notification.application.port.outbound.GuestWebPushSubscription
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.zerodeplibs.webpush.VAPIDKeyPairs
import com.zerodeplibs.webpush.key.PrivateKeySources
import com.zerodeplibs.webpush.key.PublicKeySources
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.math.BigInteger
import java.net.InetAddress
import java.net.http.HttpRequest
import java.nio.ByteBuffer
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPrivateKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Flow
import java.util.concurrent.TimeUnit
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class GuestWebPushSecurityTest {
    private val keys = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
    private val vapid =
        VAPIDKeyPairs.of(
            PrivateKeySources.ofECPrivateKey(keys.private as ECPrivateKey),
            PublicKeySources.ofECPublicKey(keys.public as ECPublicKey),
        )
    private val validator = GuestWebPushValidator { arrayOf(InetAddress.getByAddress(byteArrayOf(8, 8, 8, 8))) }
    private val subscription =
        GuestWebPushSubscription(
            "https://fcm.googleapis.com/fcm/send/test-token",
            vapid.extractPublicKeyInUncompressedFormAsString(),
            Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(16) { 42 }),
        )
    private val binding = GuestWebPushBinding(UUID.randomUUID().toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString())

    @Test
    fun `encrypted secrets are randomized and cannot move between tenant stay or device`() {
        val secrets = AesGcmGuestWebPushSecrets(ByteArray(32) { 7 }, validator)
        val encrypted = secrets.encrypt(subscription, binding)
        assertNotEquals(encrypted, secrets.encrypt(subscription, binding))
        assertFalse(encrypted.contains(subscription.endpoint))
        assertEquals(subscription.endpoint, secrets.decrypt(encrypted, binding).endpoint)
        assertEquals(subscription.p256dh, secrets.decrypt(encrypted, binding).p256dh)
        assertEquals(subscription.auth, secrets.decrypt(encrypted, binding).auth)
        listOf(
            binding.copy(accommodationId = UUID.randomUUID().toString()),
            binding.copy(reservationId = UUID.randomUUID().toString()),
            binding.copy(deviceSessionId = UUID.randomUUID().toString()),
        ).forEach { other -> assertThrows(IllegalArgumentException::class.java) { secrets.decrypt(encrypted, other) } }
        val bytes = Base64.getUrlDecoder().decode(encrypted.substring(3))
        bytes[15] = (bytes[15].toInt() xor 1).toByte()
        assertThrows(IllegalArgumentException::class.java) {
            secrets.decrypt("v1." + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes), binding)
        }
    }

    @Test
    fun `registration errors are redacted and fingerprints identify endpoints independently of keys`() {
        val secrets = AesGcmGuestWebPushSecrets(ByteArray(32) { 7 }, validator)
        val invalid = GuestWebPushSubscription("https://evil.test/secret", subscription.p256dh, subscription.auth)
        val failure = assertThrows(NotificationFailure::class.java) { secrets.validate(invalid) }
        assertEquals(NotificationFailureKind.INVALID_INPUT, failure.kind)
        assertFalse(failure.message.orEmpty().contains("secret"))
        assertEquals(64, secrets.fingerprint(subscription).length)
        assertEquals(
            secrets.fingerprint(subscription),
            secrets.fingerprint(
                GuestWebPushSubscription(subscription.endpoint, "other-key", "other-auth"),
            ),
        )
        assertNotEquals(secrets.fingerprint(subscription), secrets.fingerprint(invalid))
        val one = GuestWebPushBinding("a|b", "c", "d")
        val two = GuestWebPushBinding("a", "b|c", "d")
        val encrypted = secrets.encrypt(subscription, one)
        assertThrows(IllegalArgumentException::class.java) { secrets.decrypt(encrypted, two) }
    }

    @Test
    fun `rejects arbitrary hosts credentials redirects ports and private provider DNS`() {
        listOf(
            "http://fcm.googleapis.com/send/x",
            "https://fcm.googleapis.com.evil.test/send/x",
            "https://user@fcm.googleapis.com/send/x",
            "https://fcm.googleapis.com:8443/send/x",
            "https://fcm.googleapis.com/send/x#secret",
            "https://127.0.0.1/send/x",
        ).forEach { endpoint -> assertThrows(IllegalArgumentException::class.java) { validator.endpoint(endpoint) } }
        listOf("127.0.0.1", "10.1.1.1", "169.254.169.254", "100.64.0.1", "::1", "fc00::1").forEach { ip ->
            val privateDns = GuestWebPushValidator { arrayOf(InetAddress.getByName(ip)) }
            assertThrows(IllegalArgumentException::class.java) { privateDns.validate(subscription) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            GuestWebPushValidator { emptyArray() }.validate(subscription)
        }
    }

    @Test
    fun `rejects malformed auth and off curve public point`() {
        assertThrows(IllegalArgumentException::class.java) {
            validator.validate(GuestWebPushSubscription(subscription.endpoint, subscription.p256dh, "bad"))
        }
        val point = ByteArray(65).apply { this[0] = 4 }
        assertThrows(IllegalArgumentException::class.java) {
            validator.validate(
                GuestWebPushSubscription(
                    subscription.endpoint,
                    Base64.getUrlEncoder().withoutPadding().encodeToString(point),
                    subscription.auth,
                ),
            )
        }
    }

    @Test
    fun `transport encrypts payload sets short TTL and maps status without following redirect`() {
        var request: HttpRequest? = null
        var status = 201
        val transport =
            JdkGuestWebPushTransport(vapid, "mailto:push@example.com", validator) {
                request = it
                status
            }
        val payload = "{\"title\":\"New message\"}".toByteArray()
        assertEquals(GuestWebPushDeliveryResult.DELIVERED, transport.send(subscription, payload))
        assertEquals("60", request!!.headers().firstValue("TTL").orElseThrow())
        assertEquals("aes128gcm", request!!.headers().firstValue("Content-Encoding").orElseThrow())
        assertEquals("POST", request!!.method())
        assertEquals(10L, request!!.timeout().orElseThrow().seconds)
        assertTrue(request!!.bodyPublisher().orElseThrow().contentLength() > payload.size)
        mapOf(
            404 to GuestWebPushDeliveryResult.EXPIRED,
            410 to GuestWebPushDeliveryResult.EXPIRED,
            429 to GuestWebPushDeliveryResult.RETRYABLE_FAILURE,
            503 to GuestWebPushDeliveryResult.RETRYABLE_FAILURE,
            302 to GuestWebPushDeliveryResult.PERMANENT_FAILURE,
            400 to GuestWebPushDeliveryResult.PERMANENT_FAILURE,
        ).forEach { (code, expected) ->
            status = code
            assertEquals(expected, transport.send(subscription, payload))
        }
        assertEquals(
            GuestWebPushDeliveryResult.RETRYABLE_FAILURE,
            JdkGuestWebPushTransport(vapid, "mailto:push@example.com", validator) { throw IOException() }.send(subscription, payload),
        )
    }

    @Test
    fun `browser private key independently decrypts actual encrypted HTTP body and rejects tampering`() {
        // The UA encryption key is deliberately separate from the server VAPID signing key.
        val ua = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val uaPublic = ua.public as ECPublicKey

        fun coordinate(value: BigInteger): ByteArray =
            value
                .toByteArray()
                .takeLast(32)
                .toByteArray()
                .let { ByteArray(32 - it.size) + it }
        val uaPoint = byteArrayOf(4) + coordinate(uaPublic.w.affineX) + coordinate(uaPublic.w.affineY)
        val auth = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val browser =
            GuestWebPushSubscription(
                subscription.endpoint,
                Base64.getUrlEncoder().withoutPadding().encodeToString(uaPoint),
                Base64.getUrlEncoder().withoutPadding().encodeToString(auth),
            )
        var body = byteArrayOf()
        val transport =
            JdkGuestWebPushTransport(vapid, "mailto:push@example.com", validator) { request ->
                val output = ByteArrayOutputStream()
                val received = CompletableFuture<ByteArray>()
                request.bodyPublisher().orElseThrow().subscribe(
                    object : Flow.Subscriber<ByteBuffer> {
                        override fun onSubscribe(subscription: Flow.Subscription) = subscription.request(Long.MAX_VALUE)

                        override fun onNext(item: ByteBuffer) {
                            val bytes = ByteArray(item.remaining())
                            item.get(bytes)
                            output.write(bytes)
                        }

                        override fun onError(failure: Throwable) {
                            received.completeExceptionally(failure)
                        }

                        override fun onComplete() {
                            received.complete(output.toByteArray())
                        }
                    },
                )
                body = received.get(5, TimeUnit.SECONDS)
                201
            }
        listOf(
            "{\"type\":\"GUEST_CHAT_MESSAGE\",\"notificationId\":\"generated-test-id\"}".toByteArray(),
            "Tin nhắn tiếng Việt · 한국어".toByteArray(Charsets.UTF_8),
            ByteArray(3000) { (it % 127).toByte() },
        ).forEach { payload ->
            assertEquals(GuestWebPushDeliveryResult.DELIVERED, transport.send(browser, payload))
            assertArrayEquals(payload, decryptAsBrowser(body, ua, uaPoint, auth))
            val corrupted = body.copyOf().also { it[it.lastIndex] = (it.last().toInt() xor 1).toByte() }
            assertThrows(AEADBadTagException::class.java) { decryptAsBrowser(corrupted, ua, uaPoint, auth) }
        }
    }

    /** RFC 8291 key derivation implemented with JDK primitives, not the sender library's inverse. */
    private fun decryptAsBrowser(
        body: ByteArray,
        ua: KeyPair,
        uaPoint: ByteArray,
        auth: ByteArray,
    ): ByteArray {
        val header = ByteBuffer.wrap(body)
        val salt = ByteArray(16).also(header::get)
        val recordSize = header.int
        val keyLength = header.get().toInt() and 255
        assertEquals(65, keyLength)
        val sender = ByteArray(keyLength).also(header::get)
        assertEquals(4, sender[0].toInt())
        val ciphertext = ByteArray(header.remaining()).also(header::get)
        // Chromium accepts a single ciphertext up to rs+16; this does not assert strict RFC rs conformance.
        assertTrue(recordSize > 1 && ciphertext.size >= 17 && ciphertext.size <= recordSize.toLong() + 16)
        val point = ECPoint(BigInteger(1, sender.copyOfRange(1, 33)), BigInteger(1, sender.copyOfRange(33, 65)))
        val publicKey = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, (ua.public as ECPublicKey).params))
        val shared =
            KeyAgreement
                .getInstance("ECDH")
                .apply {
                    init(ua.private)
                    doPhase(publicKey, true)
                }.generateSecret()

        fun hmac(
            key: ByteArray,
            input: ByteArray,
        ): ByteArray =
            Mac.getInstance("HmacSHA256").run {
                init(SecretKeySpec(key, "HmacSHA256"))
                doFinal(input)
            }
        val prkKey = hmac(auth, shared)
        val ikm = hmac(prkKey, "WebPush: info".toByteArray(Charsets.US_ASCII) + byteArrayOf(0) + uaPoint + sender + byteArrayOf(1))
        val prk = hmac(salt, ikm)
        val cek = hmac(prk, "Content-Encoding: aes128gcm".toByteArray(Charsets.US_ASCII) + byteArrayOf(0, 1)).copyOf(16)
        val nonce = hmac(prk, "Content-Encoding: nonce".toByteArray(Charsets.US_ASCII) + byteArrayOf(0, 1)).copyOf(12)
        val plaintext =
            Cipher.getInstance("AES/GCM/NoPadding").run {
                init(Cipher.DECRYPT_MODE, SecretKeySpec(cek, "AES"), GCMParameterSpec(128, nonce))
                doFinal(ciphertext)
            }
        val delimiter = plaintext.indexOfLast { it != 0.toByte() }
        assertTrue(delimiter >= 0)
        assertEquals(2, plaintext[delimiter].toInt())
        return plaintext.copyOf(delimiter)
    }

    @Test
    fun `invalid subscription never reaches exchange`() {
        val transport = JdkGuestWebPushTransport(vapid, "mailto:push@example.com", validator) { error("Must not send") }
        assertEquals(
            GuestWebPushDeliveryResult.PERMANENT_FAILURE,
            transport.send(GuestWebPushSubscription("https://evil.test/send", subscription.p256dh, subscription.auth), byteArrayOf(1)),
        )
        assertEquals(GuestWebPushDeliveryResult.PERMANENT_FAILURE, transport.send(subscription, ByteArray(3001)))
    }
}
