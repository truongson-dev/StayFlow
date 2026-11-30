package com.diid.stayflow.support.adapter.outbound.media

import com.diid.stayflow.support.domain.exception.SupportFailure
import com.diid.stayflow.support.domain.exception.invalid
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.imageio.ImageIO

/** Decode JVM-supported images; validate complete container framing for WebP; check PDF signature and trailer. */
internal object SupportMediaVerifier {
    fun verify(
        type: String,
        bytes: ByteArray,
    ) = Verification().verify(type, bytes)

    /** One budget across all nested passes, isolated from concurrent uploads. */
    private class Verification {
        private var remainingStructures = 10000

        private fun consumeStructure() {
            if (remainingStructures-- <= 0) invalid("Media exceeds the 10000 structure parsing limit", "SUPPORT_MEDIA_CORRUPT")
        }

        fun verify(
            type: String,
            bytes: ByteArray,
        ) {
            try {
                when (type) {
                    "image/png", "image/jpeg" -> image(bytes)
                    "image/webp" -> webp(bytes)
                    "application/pdf" -> pdf(bytes)
                    else -> invalid("Unsupported media type", "SUPPORT_MEDIA_UNSUPPORTED_TYPE")
                }
            } catch (failure: SupportFailure) {
                throw failure
            } catch (_: Exception) {
                invalid("Corrupt media content", "SUPPORT_MEDIA_CORRUPT")
            }
        }

        private fun need(value: Boolean) {
            if (!value) invalid("Corrupt or incomplete media content", "SUPPORT_MEDIA_CORRUPT")
        }

        private fun dimensions(
            width: Long,
            height: Long,
        ) = need(width > 0 && height > 0 && width * height <= 25_000_000)

        private fun image(bytes: ByteArray) {
            ImageIO.createImageInputStream(bytes.inputStream()).use { input ->
                val readers = ImageIO.getImageReaders(input)
                need(readers.hasNext())
                val reader = readers.next()
                try {
                    reader.input = input
                    dimensions(reader.getWidth(0).toLong(), reader.getHeight(0).toLong())
                    need(reader.read(0) != null)
                } finally {
                    reader.dispose()
                }
            }
        }

        private fun ascii(
            b: ByteArray,
            p: Int,
            n: Int,
        ) = String(b, p, n, Charsets.ISO_8859_1)

        private fun uint(
            b: ByteArray,
            p: Int,
            little: Boolean = false,
        ): Long =
            ByteBuffer
                .wrap(b, p, 4)
                .order(if (little) ByteOrder.LITTLE_ENDIAN else ByteOrder.BIG_ENDIAN)
                .int
                .toLong() and 0xffffffffL

        private fun u(
            b: ByteArray,
            p: Int,
        ) = b[p].toInt() and 255

        private fun webp(b: ByteArray) {
            need(b.size >= 20 && ascii(b, 0, 4) == "RIFF" && ascii(b, 8, 4) == "WEBP" && uint(b, 4, true) + 8 == b.size.toLong())
            var p = 12
            var frames = 0
            while (p < b.size) {
                consumeStructure()
                need(p + 8 <= b.size)
                val tag = ascii(b, p, 4)
                val size = uint(b, p + 4, true)
                need(size <= b.size - p - 8)
                val start = p + 8
                when (tag) {
                    "VP8 " -> {
                        need(
                            size > 10 && (u(b, start) and 1) == 0 && u(b, start + 3) == 0x9d && u(b, start + 4) == 1 &&
                                u(b, start + 5) == 0x2a,
                        )
                        dimensions(
                            ((u(b, start + 6) or (u(b, start + 7) shl 8)) and 0x3fff).toLong(),
                            (
                                (u(b, start + 8) or (u(b, start + 9) shl 8)) and
                                    0x3fff
                            ).toLong(),
                        )
                        frames++
                    }

                    "VP8L" -> {
                        need(size > 5 && u(b, start) == 0x2f)
                        val bits = uint(b, start + 1, true)
                        need(bits ushr 29 == 0L)
                        dimensions((bits and 0x3fff) + 1, ((bits ushr 14) and 0x3fff) + 1)
                        frames++
                    }

                    "VP8X" -> {
                        need(size == 10L)
                        val w =
                            u(b, start + 4) or (u(b, start + 5) shl 8) or (u(b, start + 6) shl 16)
                        val h =
                            u(b, start + 7) or (u(b, start + 8) shl 8) or (u(b, start + 9) shl 16)
                        dimensions(w.toLong() + 1, h.toLong() + 1)
                    }
                }
                p = start + size.toInt() + (size.toInt() and 1)
                need(p <= b.size)
            }
            need(p == b.size && frames > 0)
        }

        private fun pdf(b: ByteArray) {
            need(b.size >= 12 && ascii(b, 0, 5) == "%PDF-")
            val tail = String(b.takeLast(1024).toByteArray(), Charsets.ISO_8859_1).trimEnd()
            need(tail.endsWith("%%EOF"))
        }
    }
}
