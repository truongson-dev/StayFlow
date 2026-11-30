package com.diid.stayflow.guest

import com.diid.stayflow.guest.adapter.outbound.persistence.JdbcGuestRepository
import com.diid.stayflow.guest.adapter.outbound.security.AesGcmPersonalDataProtection
import com.diid.stayflow.guest.adapter.outbound.security.GuestDataProtectionKeys
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.GuestSource
import org.springframework.jdbc.core.JdbcTemplate
import java.time.Instant
import java.util.Base64

/** Synthetic test data only, using the same AES boundary as runtime writes. */
object GuestFixtures {
    fun insert(
        jdbc: JdbcTemplate,
        id: String,
        tenant: String,
        code: String,
        name: String,
        phone: String? = null,
        source: String = "DIRECT",
        email: String? = null,
    ) {
        val keys = GuestDataProtectionKeys.parse("test-1", key(4), "", key(5))
        val repository = JdbcGuestRepository(jdbc, AesGcmPersonalDataProtection(keys))
        val now = Instant.now()
        repository.insert(
            Guest(id, tenant, code, GuestProfile(name, phone, email, null, GuestSource.valueOf(source), emptyList(), null), true, now, now),
        )
    }

    fun key(seed: Int): String = Base64.getEncoder().encodeToString(ByteArray(32) { seed.toByte() })
}
