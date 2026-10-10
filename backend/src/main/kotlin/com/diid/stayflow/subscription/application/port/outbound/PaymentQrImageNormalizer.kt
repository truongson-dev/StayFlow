package com.diid.stayflow.subscription.application.port.outbound

fun interface PaymentQrImageNormalizer {
    /** Bounded decoding and re-encoding: only static PNG/JPEG, without embedded metadata. */
    fun normalize(bytes: ByteArray): ByteArray
}
