package com.diid.stayflow.subscription.adapter.outbound.media

import com.diid.stayflow.subscription.application.port.outbound.PaymentQrImageNormalizer
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.model.PaymentQr
import java.io.ByteArrayOutputStream
import javax.imageio.ImageIO
import javax.imageio.stream.MemoryCacheImageInputStream

class ImageIoPaymentQrNormalizer : PaymentQrImageNormalizer {
    override fun normalize(bytes: ByteArray): ByteArray {
        if (bytes.isEmpty() || bytes.size > PaymentQr.MAX_IMAGE_BYTES) invalid("QR image must be at most 1 MiB")
        try {
            MemoryCacheImageInputStream(bytes.inputStream()).use { input ->
                val readers = ImageIO.getImageReaders(input)
                if (!readers.hasNext()) invalid("Upload a PNG or JPEG image")
                val reader = readers.next()
                try {
                    if (reader.formatName.lowercase() !in setOf("png", "jpeg", "jpg")) invalid("Upload a PNG or JPEG image")
                    reader.input = input
                    if (reader.getWidth(0) !in 1..2048 || reader.getHeight(0) !in 1..2048) invalid("QR image exceeds 2048 pixels")
                    val image = reader.read(0) ?: invalid("Invalid QR image")
                    val output = ByteArrayOutputStream()
                    if (!ImageIO.write(image, "png", output)) invalid("Invalid QR image")
                    if (output.size() > PaymentQr.MAX_IMAGE_BYTES) invalid("QR image must be at most 1 MiB")
                    return output.toByteArray()
                } finally {
                    reader.dispose()
                }
            }
        } catch (error: SubscriptionFailure) {
            throw error
        } catch (_: Exception) {
            invalid("Invalid QR image")
        }
    }
}
