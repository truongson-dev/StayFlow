package com.diid.stayflow.support.adapter.outbound.media

import com.diid.stayflow.support.application.port.outbound.SupportMediaStorage
import com.diid.stayflow.support.application.port.outbound.SupportStoredMedia
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.util.UUID

class FilesystemSupportMediaStorage(
    root: Path,
) : SupportMediaStorage {
    private val root = root.toAbsolutePath().normalize()

    init {
        Files.createDirectories(this.root)
        require(!Files.isSymbolicLink(this.root))
    }

    override fun store(
        input: InputStream,
        contentType: String,
    ): SupportStoredMedia {
        SupportMediaPolicy.type(contentType)
        val key = UUID.randomUUID().toString()
        val file = path(key)
        try {
            var size = 0L
            Files.newOutputStream(file, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE).use { output ->
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    size += count
                    if (size > SupportMediaPolicy.MAX_BYTES) SupportMediaPolicy.tooLarge()
                    output.write(buffer, 0, count)
                }
            }
            SupportMediaPolicy.validate(contentType, size)
            val bytes = Files.readAllBytes(file)
            if (contentType == "image/png" &&
                !bytes.take(8).toByteArray().contentEquals(byteArrayOf(-119, 80, 78, 71, 13, 10, 26, 10))
            ) {
                invalid("Content type mismatch", "SUPPORT_MEDIA_TYPE_MISMATCH")
            }
            if (contentType == "image/jpeg" &&
                (bytes.size < 3 || bytes[0] != (-1).toByte() || bytes[1] != (-40).toByte() || bytes[2] != (-1).toByte())
            ) {
                invalid("Content type mismatch", "SUPPORT_MEDIA_TYPE_MISMATCH")
            }
            SupportMediaVerifier.verify(contentType, bytes)
            return SupportStoredMedia(key, size)
        } catch (failure: Exception) {
            Files.deleteIfExists(file)
            throw failure
        }
    }

    override fun open(key: String): InputStream {
        val file = path(key)
        if (!Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) missing()
        return Files.newInputStream(file, LinkOption.NOFOLLOW_LINKS)
    }

    override fun delete(key: String) {
        Files.deleteIfExists(path(key))
    }

    private fun path(key: String): Path {
        if (!key.matches(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))) invalid("Invalid storage key")
        return root.resolve(key)
    }
}
