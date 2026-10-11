package com.diid.stayflow.communication.adapter.outbound.persistence

import com.diid.stayflow.communication.domain.model.PttDevice
import com.diid.stayflow.communication.domain.port.outbound.PttDeviceRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcPttDeviceRepository(
    private val jdbc: JdbcTemplate,
) : PttDeviceRepository {
    override fun save(device: PttDevice) {
        jdbc.update(
            """INSERT INTO communication_ptt_devices(accommodation_id,channel_id,staff_id,device_id,channel_uuid,token,expires_at,is_active,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(staff_id,device_id) DO UPDATE SET accommodation_id=excluded.accommodation_id,channel_id=excluded.channel_id,channel_uuid=excluded.channel_uuid,token=excluded.token,expires_at=excluded.expires_at,is_active=excluded.is_active,updated_at=excluded.updated_at""",
            device.accommodationId,
            device.channelId,
            device.staffId,
            device.deviceId,
            device.channelUuid,
            device.token,
            Timestamp.from(device.expiresAt),
            device.active,
            Timestamp.from(device.updatedAt),
        )
    }

    override fun revoke(
        scope: String,
        staffId: String,
        deviceId: String,
        now: Instant,
    ) {
        jdbc.update(
            "UPDATE communication_ptt_devices SET is_active=false,updated_at=? WHERE accommodation_id=? AND staff_id=? AND device_id=?",
            Timestamp.from(now),
            scope,
            staffId,
            deviceId,
        )
    }

    override fun acknowledge(
        scope: String,
        channelId: String,
        staffId: String,
        deviceId: String,
        wakeId: String,
        now: Instant,
    ) {
        jdbc.update(
            """UPDATE communication_ptt_devices SET wake_receipts=coalesce((SELECT jsonb_object_agg(key,value) FROM jsonb_each(wake_receipts) WHERE (value #>> '{}')::timestamptz > ?::timestamptz - interval '60 seconds'),'{}'::jsonb) || jsonb_build_object(?::text,?::text)
            WHERE accommodation_id=? AND channel_id=? AND staff_id=? AND device_id=? AND is_active AND expires_at>?""",
            Timestamp.from(now),
            wakeId,
            now.toString(),
            scope,
            channelId,
            staffId,
            deviceId,
            Timestamp.from(now),
        )
    }

    override fun ready(
        scope: String,
        channelId: String,
        wakeId: String,
    ): Set<String> =
        jdbc
            .queryForList(
                "SELECT staff_id || '|' || device_id FROM communication_ptt_devices WHERE accommodation_id=? AND channel_id=? AND is_active AND wake_receipts ?? ?",
                String::class.java,
                scope,
                channelId,
                wakeId,
            ).map(::requireNotNull)
            .toSet()

    override fun active(
        scope: String,
        channelId: String,
        now: Instant,
    ): List<PttDevice> =
        jdbc.query(
            "SELECT * FROM communication_ptt_devices WHERE accommodation_id=? AND channel_id=? AND is_active AND expires_at>? ORDER BY staff_id,device_id LIMIT 100",
            { row, _ ->
                PttDevice(
                    row.getString("accommodation_id"),
                    row.getString("channel_id"),
                    row.getString("staff_id"),
                    row.getString("device_id"),
                    row.getString("channel_uuid"),
                    row.getString("token"),
                    row.getTimestamp("expires_at").toInstant(),
                    row.getBoolean("is_active"),
                    row.getTimestamp("updated_at").toInstant(),
                )
            },
            scope,
            channelId,
            Timestamp.from(now),
        )
}
