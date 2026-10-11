package com.diid.stayflow.task.adapter.outbound.media

import com.diid.stayflow.task.application.port.outbound.TaskMediaStorage
import com.diid.stayflow.task.application.port.outbound.TaskStoredMedia
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.exception.payloadTooLarge
import com.diid.stayflow.task.domain.service.TaskMediaAcceptance
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.util.UUID

/** Private blobs. Public downloads must first resolve authorized Task attachment metadata. */
class FilesystemTaskMediaStorage(
    root: Path,
    private val imageLimit: Long,
    private val videoLimit: Long,
) : TaskMediaStorage {
    private val root = root.toAbsolutePath().normalize()

    init {
        require(imageLimit > 0 && videoLimit > 0)
        Files.createDirectories(this.root)
        require(!Files.isSymbolicLink(this.root))
    }

    override fun store(
        input: InputStream,
        acceptance: TaskMediaAcceptance,
    ): TaskStoredMedia {
        val type = acceptance.mediaType
        val configuredLimit = if (type.startsWith("image/")) imageLimit else videoLimit
        val limit = minOf(acceptance.maxBytes, configuredLimit)
        val key = UUID.randomUUID().toString()
        val path = path(key)
        try {
            var size = 0L
            Files.newOutputStream(path, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use { out ->
                val buffer = ByteArray(8192)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    size += n
                    if (size >
                        limit
                    ) {
                        payloadTooLarge("Media exceeds configured size limit", "TASK_MEDIA_TOO_LARGE", mapOf("maxBytes" to limit))
                    }
                    out.write(buffer, 0, n)
                }
            }
            val bytes = Files.newInputStream(path).use { it.readNBytes(32) }
            if (size == 0L || !matches(type, bytes)) invalid("Media contents do not match the declared type", "TASK_MEDIA_TYPE_MISMATCH")
            TaskMediaVerifier.verify(type, Files.readAllBytes(path))
            return TaskStoredMedia(key, type, size)
        } catch (failure: Exception) {
            Files.deleteIfExists(path)
            throw failure
        }
    }

    override fun open(key: String): InputStream {
        val path = path(key)
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) missing()
        return Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)
    }

    override fun exists(key: String) = Files.isRegularFile(path(key), LinkOption.NOFOLLOW_LINKS)

    override fun delete(key: String) {
        Files.deleteIfExists(path(key))
    }

    private fun path(key: String): Path {
        if (!key.matches(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))) invalid("Invalid storage key")
        return root.resolve(key)
    }

    private fun matches(
        type: String,
        b: ByteArray,
    ): Boolean {
        fun hex(vararg prefix: Int) = b.size >= prefix.size && prefix.indices.all { (b[it].toInt() and 255) == prefix[it] }

        fun ascii(
            start: Int,
            text: String,
        ) = b.size >= start + text.length && String(b, start, text.length, Charsets.US_ASCII) == text
        return when (type) {
            "image/jpeg" -> hex(255, 216, 255)
            "image/png" -> hex(137, 80, 78, 71, 13, 10, 26, 10)
            "image/webp" -> ascii(0, "RIFF") && ascii(8, "WEBP")
            "video/webm" -> hex(26, 69, 223, 163)
            "video/mp4", "video/quicktime" -> ascii(4, "ftyp")
            else -> false
        }
    }
}
