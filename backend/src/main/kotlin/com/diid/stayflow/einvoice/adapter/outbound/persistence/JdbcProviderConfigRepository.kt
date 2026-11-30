package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.domain.model.ProviderConfig
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderConfigRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp

/** `integration_configs` row of provider MISA: `settings = {taxCode, username}`, credentials only in `secret_ref`. */
class JdbcProviderConfigRepository(
    private val jdbc: JdbcTemplate,
) : ProviderConfigRepository {
    override fun find(
        accommodationId: String,
        lock: Boolean,
    ): ProviderConfig? =
        jdbc
            .query(
                "SELECT id, accommodation_id, endpoint, enabled, settings::text AS settings, secret_ref, created_at, updated_at " +
                    "FROM integration_configs WHERE accommodation_id = ? AND provider = '$PROVIDER'${if (lock) " FOR UPDATE" else ""}",
                ROW,
                accommodationId,
            ).singleOrNull()

    override fun save(config: ProviderConfig) {
        jdbc.update(
            """
            INSERT INTO integration_configs (id, accommodation_id, provider, endpoint, enabled, settings, secret_ref, created_at, updated_at)
            VALUES (?, ?, '$PROVIDER', ?, ?, CAST(? AS jsonb), ?, ?, ?)
            ON CONFLICT (accommodation_id, provider) DO UPDATE SET endpoint = EXCLUDED.endpoint, enabled = EXCLUDED.enabled,
                settings = EXCLUDED.settings, secret_ref = EXCLUDED.secret_ref, updated_at = EXCLUDED.updated_at
            """.trimIndent(),
            config.id,
            config.accommodationId,
            config.endpoint,
            config.enabled,
            JSON.writeValueAsString(mapOf("taxCode" to config.taxCode, "username" to config.username)),
            config.secretRef,
            Timestamp.from(config.createdAt),
            Timestamp.from(config.updatedAt),
        )
    }

    private companion object {
        const val PROVIDER = "MISA"
        val JSON = ObjectMapper()

        val ROW =
            RowMapper { r, _ ->
                val settings = JSON.readTree(r.getString("settings"))
                ProviderConfig(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("endpoint"),
                    r.getBoolean("enabled"),
                    settings.path("taxCode").asText(""),
                    settings.path("username").asText(""),
                    r.getString("secret_ref"),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                )
            }
    }
}
