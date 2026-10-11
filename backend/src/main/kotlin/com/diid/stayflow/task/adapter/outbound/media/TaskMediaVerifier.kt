package com.diid.stayflow.task.adapter.outbound.media

import com.diid.stayflow.task.domain.exception.TaskFailure
import com.diid.stayflow.task.domain.exception.invalid
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.imageio.ImageIO

/** Decode JVM-supported images; validate complete container framing for WebP and video. */
internal object TaskMediaVerifier {
    fun verify(
        type: String,
        bytes: ByteArray,
    ) = Verification().verify(type, bytes)

    /** One budget across all nested passes, isolated from concurrent uploads. */
    private class Verification {
        private var remainingStructures = 10000

        private fun consumeStructure() {
            if (remainingStructures-- <= 0) invalid("Media exceeds the 10000 structure parsing limit", "TASK_MEDIA_CORRUPT")
        }

        fun verify(
            type: String,
            bytes: ByteArray,
        ) {
            try {
                when (type) {
                    "image/png", "image/jpeg" -> image(bytes)
                    "image/webp" -> webp(bytes)
                    "video/mp4", "video/quicktime" -> iso(bytes, type)
                    "video/webm" -> webm(bytes)
                    else -> invalid("Unsupported media type", "TASK_MEDIA_UNSUPPORTED_TYPE")
                }
            } catch (failure: TaskFailure) {
                throw failure
            } catch (_: Exception) {
                invalid("Corrupt media content", "TASK_MEDIA_CORRUPT")
            }
        }

        private fun need(value: Boolean) {
            if (!value) invalid("Corrupt or incomplete media content", "TASK_MEDIA_CORRUPT")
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

        private data class Box(
            val tag: String,
            val start: Int,
            val end: Int,
        )

        private fun boxes(
            b: ByteArray,
            start: Int,
            end: Int,
        ): List<Box> {
            val out = mutableListOf<Box>()
            var p = start
            while (p < end) {
                consumeStructure()
                need(end - p >= 8)
                var size = uint(b, p)
                var header = 8
                if (size == 1L) {
                    need(end - p >= 16)
                    size = ByteBuffer.wrap(b, p + 8, 8).long
                    header = 16
                }
                if (size == 0L) size = (end - p).toLong()
                need(size >= header && size <= end - p)
                out += Box(ascii(b, p + 4, 4), p + header, p + size.toInt())
                p += size.toInt()
            }
            return out
        }

        private fun iso(
            b: ByteArray,
            type: String,
        ) {
            val root = boxes(b, 0, b.size)
            val ftyp = root.firstOrNull { it.tag == "ftyp" } ?: invalid("Missing video file type", "TASK_MEDIA_CORRUPT")
            need(ftyp.end - ftyp.start >= 8)
            val brand = ascii(b, ftyp.start, 4)
            need(
                if (type ==
                    "video/quicktime"
                ) {
                    brand == "qt  "
                } else {
                    brand in setOf("isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "dash", "msdh", "msix")
                },
            )
            need(root.any { it.tag == "mdat" && it.end > it.start })
            val movie = root.firstOrNull { it.tag == "moov" } ?: invalid("Missing video movie metadata", "TASK_MEDIA_CORRUPT")
            val movieBoxes = boxes(b, movie.start, movie.end)
            need(movieBoxes.any { it.tag == "mvhd" && it.end - it.start >= 20 })
            var video = false
            for (track in movieBoxes.filter { it.tag == "trak" }) {
                val trackBoxes = boxes(b, track.start, track.end)
                need(trackBoxes.any { it.tag == "tkhd" && it.end - it.start >= 20 })
                val media = trackBoxes.firstOrNull { it.tag == "mdia" } ?: continue
                val mediaBoxes = boxes(b, media.start, media.end)
                val handler = mediaBoxes.firstOrNull { it.tag == "hdlr" } ?: continue
                if (handler.end - handler.start < 12 || ascii(b, handler.start + 8, 4) != "vide") continue
                val minf = mediaBoxes.firstOrNull { it.tag == "minf" } ?: continue
                val stbl = boxes(b, minf.start, minf.end).firstOrNull { it.tag == "stbl" } ?: continue
                val stsd = boxes(b, stbl.start, stbl.end).firstOrNull { it.tag == "stsd" } ?: continue
                need(stsd.end - stsd.start >= 8 && uint(b, stsd.start + 4) > 0)
                val descriptions = boxes(b, stsd.start + 8, stsd.end)
                need(descriptions.isNotEmpty() && descriptions.all { it.end - it.start >= 78 })
                for (description in descriptions) {
                    dimensions(
                        ((u(b, description.start + 24) shl 8) or u(b, description.start + 25)).toLong(),
                        (
                            (u(b, description.start + 26) shl 8) or
                                u(b, description.start + 27)
                        ).toLong(),
                    )
                }
                video = true
            }
            need(video)
        }

        private data class Element(
            val id: Long,
            val start: Int,
            val end: Int,
        )

        private fun elements(
            b: ByteArray,
            from: Int,
            end: Int,
        ): List<Element> {
            val result = mutableListOf<Element>()
            var p = from

            fun vint(id: Boolean): Pair<Long, Int> {
                need(p < end && u(b, p) != 0)
                val first = u(b, p)
                val width = Integer.numberOfLeadingZeros(first) - 23
                need(width in 1..8 && p + width <= end && (!id || width <= 4))
                var value = (if (id) first else first and (0xff ushr width)).toLong()
                repeat(width - 1) { value = (value shl 8) or u(b, p + 1 + it).toLong() }
                p += width
                return value to width
            }
            while (p < end) {
                consumeStructure()
                val id = vint(true).first
                val (size, width) = vint(false)
                val unknown = size == (1L shl (7 * width)) - 1
                need(!unknown || id == 0x18538067L || id == 0x1f43b675L)
                val bound =
                    if (unknown) {
                        end
                    } else {
                        need(size <= end - p)
                        p + size.toInt()
                    }
                result += Element(id, p, bound)
                p = bound
            }
            return result
        }

        private fun webm(b: ByteArray) {
            val root = elements(b, 0, b.size)
            val header = root.firstOrNull { it.id == 0x1a45dfa3L } ?: invalid("Missing EBML header", "TASK_MEDIA_CORRUPT")
            need(elements(b, header.start, header.end).any { it.id == 0x4282L && ascii(b, it.start, it.end - it.start) == "webm" })
            val segment = root.firstOrNull { it.id == 0x18538067L } ?: invalid("Missing WebM segment", "TASK_MEDIA_CORRUPT")
            val children = elements(b, segment.start, segment.end)
            val tracks = children.firstOrNull { it.id == 0x1654ae6bL } ?: invalid("Missing WebM tracks", "TASK_MEDIA_CORRUPT")
            need(
                elements(b, tracks.start, tracks.end).filter { it.id == 0xaeL }.any { track ->
                    val fields = elements(b, track.start, track.end)
                    fields.any { it.id == 0x83L && it.end - it.start == 1 && u(b, it.start) == 1 } &&
                        fields.any { it.id == 0x86L && ascii(b, it.start, it.end - it.start) in setOf("V_VP8", "V_VP9", "V_AV1") }
                },
            )
            need(
                children.filter { it.id == 0x1f43b675L }.any { cluster ->
                    elements(b, cluster.start, cluster.end).any {
                        (
                            it.id == 0xa3L ||
                                it.id == 0xa0L
                        ) &&
                            it.end - it.start > 4
                    }
                },
            )
        }
    }
}
