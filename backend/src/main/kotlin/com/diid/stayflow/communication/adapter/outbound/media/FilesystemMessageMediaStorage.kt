package com.diid.stayflow.communication.adapter.outbound.media

import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.port.outbound.StoredMessageMedia
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.security.MessageDigest
import java.util.UUID

class FilesystemMessageMediaStorage(
    root: Path,
    private val maxBytes: Long = MessageMediaPolicy.MAX_ATTACHMENT_BYTES,
) : MessageMediaStorage {
    private val root = root.toAbsolutePath().normalize()

    init {
        require(maxBytes > 0)
        Files.createDirectories(this.root)
        require(!Files.isSymbolicLink(this.root))
    }

    override fun store(
        content: ByteArray,
        claimedMediaType: String?,
        originalFilename: String?,
    ): StoredMessageMedia {
        communicationRequire(
            content.isNotEmpty(),
            CommunicationFailureKind.INVALID_INPUT,
            "Attachment is empty",
            "COMMUNICATION_INVALID_MEDIA",
        )
        communicationRequire(
            content.size <= maxBytes,
            CommunicationFailureKind.PAYLOAD_TOO_LARGE,
            "Attachment exceeds configured size limit",
            "COMMUNICATION_MEDIA_TOO_LARGE",
            mapOf("maxBytes" to maxBytes),
        )
        val actual = identify(content)
        if (actual in setOf("image/png", "image/jpeg")) verifyImage(content)
        MessageMediaPolicy.requireMedia(content.size.toLong(), actual, claimedMediaType)
        val key = UUID.randomUUID().toString()
        var created = false
        try {
            Files.newOutputStream(path(key), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use {
                created = true
                it.write(content)
            }
        } catch (_: java.io.IOException) {
            if (created) runCatching { Files.deleteIfExists(path(key)) }
            throw CommunicationFailure(
                "COMMUNICATION_MEDIA_UNAVAILABLE",
                CommunicationFailureKind.UNAVAILABLE,
                "Media storage is unavailable",
            )
        }
        return StoredMessageMedia(key, actual, content.size.toLong())
    }

    override fun read(storageKey: String): java.io.InputStream =
        try {
            Files.newInputStream(path(storageKey), LinkOption.NOFOLLOW_LINKS)
        } catch (_: java.io.IOException) {
            throw CommunicationFailure("COMMUNICATION_MEDIA_UNAVAILABLE", CommunicationFailureKind.UNAVAILABLE, "Media is unavailable")
        }

    override fun exists(storageKey: String) = Files.isRegularFile(path(storageKey), LinkOption.NOFOLLOW_LINKS)

    override fun remove(storageKey: String) {
        Files.deleteIfExists(path(storageKey))
    }

    override fun digest(content: ByteArray) = MessageDigest.getInstance("SHA-256").digest(content).joinToString("") { "%02x".format(it) }

    private fun path(key: String): Path {
        communicationRequire(
            Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}").matches(key),
            CommunicationFailureKind.INVALID_INPUT,
            "Invalid storage key",
        )
        return root.resolve(key)
    }

    private fun verifyImage(bytes: ByteArray) {
        try {
            javax.imageio.ImageIO.createImageInputStream(java.io.ByteArrayInputStream(bytes)).use { input ->
                val readers = javax.imageio.ImageIO.getImageReaders(input)
                communicationRequire(
                    readers.hasNext(),
                    CommunicationFailureKind.INVALID_INPUT,
                    "Invalid image content",
                    "COMMUNICATION_INVALID_MEDIA",
                )
                val reader = readers.next()
                try {
                    reader.input = input
                    val width = reader.getWidth(0)
                    val height = reader.getHeight(0)
                    communicationRequire(
                        width > 0 && height > 0 && width.toLong() * height <= 25_000_000,
                        CommunicationFailureKind.INVALID_INPUT,
                        "Image dimensions exceed the supported limit",
                        "COMMUNICATION_INVALID_MEDIA",
                    )
                    communicationRequire(
                        reader.read(0) != null,
                        CommunicationFailureKind.INVALID_INPUT,
                        "Invalid image content",
                        "COMMUNICATION_INVALID_MEDIA",
                    )
                } finally {
                    reader.dispose()
                }
            }
        } catch (failure: CommunicationFailure) {
            throw failure
        } catch (_: Exception) {
            throw CommunicationFailure("COMMUNICATION_INVALID_MEDIA", CommunicationFailureKind.INVALID_INPUT, "Invalid image content")
        }
    }

    private fun identify(bytes: ByteArray): String {
        fun prefix(vararg values: Int) = bytes.size >= values.size && values.indices.all { (bytes[it].toInt() and 255) == values[it] }

        fun ascii(
            start: Int,
            size: Int,
        ) = if (bytes.size >= start + size) String(bytes, start, size, Charsets.US_ASCII) else ""
        return when {
            prefix(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) && bytes.size >= 24 -> "image/png"

            prefix(0xff, 0xd8, 0xff) && bytes.size >= 4 -> "image/jpeg"

            ascii(0, 4) == "RIFF" && ascii(8, 4) == "WEBP" && bytes.size >= 16 -> "image/webp"

            ascii(
                4,
                4,
            ) == "ftyp" && ascii(8, 4) in setOf("isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "dash", "msdh", "msix") -> "video/mp4"

            ascii(4, 4) == "ftyp" && ascii(8, 4) == "qt  " -> "video/quicktime"

            prefix(
                0x1a,
                0x45,
                0xdf,
                0xa3,
            ) && String(bytes, 0, minOf(bytes.size, 4096), Charsets.ISO_8859_1).contains("webm") -> "video/webm"

            else -> throw CommunicationFailure(
                "COMMUNICATION_INVALID_MEDIA",
                CommunicationFailureKind.INVALID_INPUT,
                "Media content format cannot be identified",
            )
        }
    }
}
