package com.diid.stayflow.einvoice.adapter.outbound.security

import java.util.Base64

/**
 * Keys sealing MISA credentials. [active] seals new secrets under its key id; [decryption] also holds retired keys
 * (`id=base64,id=base64`) for secrets sealed before a rotation. Blank settings leave the MISA integration
 * unavailable (fail closed); malformed settings fail startup.
 */
class EinvoiceSecretKeys private constructor(
    val active: Pair<String, ByteArray>?,
    val decryption: Map<String, ByteArray>,
) {
    companion object {
        private val KEY_ID = Regex("^[A-Za-z0-9._-]{1,64}$")
        private const val KEY_BYTES = 32

        fun parse(
            keyId: String,
            key: String,
            retiredKeys: String,
        ): EinvoiceSecretKeys {
            val active =
                if (keyId.isBlank() && key.isBlank()) {
                    null
                } else {
                    require(keyId.isNotBlank() && key.isNotBlank()) { "einvoice.data-protection key id and key must be set together" }
                    id(keyId.trim()) to material(key, "einvoice.data-protection.key")
                }
            val retired =
                retiredKeys
                    .split(',')
                    .map(String::trim)
                    .filter(String::isNotEmpty)
                    .associate { entry ->
                        val separator = entry.indexOf('=')
                        require(separator > 0) { "einvoice.data-protection.retired-keys entries must read id=base64" }
                        id(entry.substring(0, separator).trim()) to
                            material(entry.substring(separator + 1), "einvoice.data-protection.retired-keys")
                    }
            if (active != null) require(active.first !in retired) { "The active e-invoice key id is also listed as retired" }
            return EinvoiceSecretKeys(active, retired + listOfNotNull(active))
        }

        private fun id(value: String): String = value.also { require(KEY_ID.matches(it)) { "E-invoice key ids must match $KEY_ID" } }

        private fun material(
            value: String,
            property: String,
        ): ByteArray {
            val bytes =
                try {
                    Base64.getDecoder().decode(value.trim())
                } catch (_: IllegalArgumentException) {
                    error("$property must be base64")
                }
            require(bytes.size == KEY_BYTES) { "$property must decode to exactly $KEY_BYTES bytes" }
            return bytes
        }
    }
}
