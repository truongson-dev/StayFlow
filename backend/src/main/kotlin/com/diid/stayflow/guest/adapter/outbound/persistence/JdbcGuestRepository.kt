package com.diid.stayflow.guest.adapter.outbound.persistence

import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestContact
import com.diid.stayflow.guest.domain.model.GuestPage
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.GuestSearch
import com.diid.stayflow.guest.domain.model.GuestSource
import com.diid.stayflow.guest.domain.model.SealedPersonalData
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.PreparedStatementSetter
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant
import java.util.Locale

class JdbcGuestRepository(
    private val jdbc: JdbcTemplate,
    private val protection: PersonalDataProtection,
) : GuestRepository {
    override fun find(
        accommodationId: String,
        id: String,
    ): Guest? = jdbc.query("$SELECT WHERE g.accommodation_id = ? AND g.id = ?", rowMapper, accommodationId, id).singleOrNull()

    override fun findAll(
        accommodationId: String,
        ids: Collection<String>,
    ): List<Guest> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE g.accommodation_id = ? AND g.id = ANY(?) ORDER BY g.code",
            PreparedStatementSetter { statement ->
                statement.setString(1, accommodationId)
                statement.setArray(2, statement.connection.createArrayOf("text", ids.toTypedArray()))
            },
            rowMapper,
        )
    }

    override fun search(
        accommodationId: String,
        search: GuestSearch,
    ): GuestPage {
        val sql = StringBuilder("$SELECT WHERE g.accommodation_id = ?")
        val args = mutableListOf<Any>(accommodationId)
        search.tag?.let {
            sql.append(" AND ? = ANY(g.tags)")
            args += it
        }
        search.source?.let {
            sql.append(" AND g.source = ?")
            args += it.name
        }
        sql.append(" ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?")
        // Substring search cannot use ciphertext. Scan bounded pages inside the tenant, decrypting only here.
        val wanted = search.text
        val wantedPhone =
            com.diid.stayflow.guest.domain.service.GuestProfileRules
                .phoneSearchKey(search.text)
        val skip = search.page.toLong() * search.size
        val matches = mutableListOf<Guest>()
        var seen = 0L
        var offset = 0L
        do {
            val page = jdbc.query(sql.toString(), rowMapper, *(args + listOf(100, offset)).toTypedArray())
            for (guest in page) {
                if (wanted != null &&
                    listOf(guest.code, guest.profile.fullName, guest.profile.phone, guest.profile.email)
                        .none {
                            com.diid.stayflow.guest.domain.service.GuestProfileRules
                                .matchesText(it, wanted)
                        } &&
                    (
                        wantedPhone == null ||
                            com.diid.stayflow.guest.domain.service.GuestProfileRules
                                .phoneSearchKey(guest.profile.phone) != wantedPhone
                    )
                ) {
                    continue
                }
                if (seen++ >= skip) matches += guest
                if (matches.size > search.size) return GuestPage(matches.take(search.size), true)
            }
            offset += page.size
        } while (page.size == 100)
        return GuestPage(matches, false)
    }

    override fun findByPhone(
        accommodationId: String,
        phone: String,
    ): Guest? =
        jdbc
            .query(
                "$SELECT WHERE g.accommodation_id = ? AND g.phone_hash = ?",
                rowMapper,
                accommodationId,
                protection.contactHash(accommodationId, "phone", phone),
            ).singleOrNull()

    override fun findByEmail(
        accommodationId: String,
        email: String,
    ): Guest? =
        jdbc
            .query(
                "$SELECT WHERE g.accommodation_id = ? AND g.email_hash = ?",
                rowMapper,
                accommodationId,
                protection.contactHash(accommodationId, "email", email.lowercase(Locale.ROOT)),
            ).singleOrNull()

    override fun lockProfiles(accommodationId: String) {
        jdbc.query("select pg_advisory_xact_lock(hashtext(?), hashtext('guest.profile'))", { _ -> }, accommodationId)
    }

    override fun highestSequence(
        accommodationId: String,
        prefix: String,
    ): Int? =
        jdbc.queryForObject(
            "SELECT max(substring(code from ?)::int) FROM guests WHERE accommodation_id = ? AND code LIKE ? " +
                "AND substring(code from ?) ~ '^[0-9]+$'",
            Int::class.javaObjectType,
            prefix.length + 1,
            accommodationId,
            "$prefix%",
            prefix.length + 1,
        )

    override fun purged(
        accommodationId: String,
        id: String,
    ): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM guest_common WHERE accommodation_id = ? AND id = ? AND purged_at IS NOT NULL)",
            Boolean::class.javaObjectType,
            accommodationId,
            id,
        ) == true

    override fun anonymise(
        guest: Guest,
        now: Instant,
    ) {
        val open =
            jdbc.queryForList(
                "SELECT id FROM guest_common WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL FOR UPDATE",
                String::class.java,
                guest.accommodationId,
                guest.id,
            )
        if (open.isEmpty()) return
        storeContact(guest.copy(updatedAt = now))
        jdbc.update(
            "UPDATE guests SET phone_hash = NULL, email_hash = NULL, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            Timestamp.from(now),
            guest.accommodationId,
            guest.id,
        )
        jdbc.update(
            "UPDATE guest_common SET anonymised_at = ? WHERE accommodation_id = ? AND id = ?",
            Timestamp.from(now),
            guest.accommodationId,
            guest.id,
        )
    }

    override fun insert(guest: Guest) {
        jdbc.update(
            "INSERT INTO guests(id, accommodation_id, code, phone_hash, email_hash, nationality, source, tags, is_active, " +
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ) { statement ->
            val profile = guest.profile
            statement.setString(1, guest.id)
            statement.setString(2, guest.accommodationId)
            statement.setString(3, guest.code)
            statement.setString(4, profile.phone?.let { protection.contactHash(guest.accommodationId, "phone", it) })
            statement.setString(5, profile.email?.let { protection.contactHash(guest.accommodationId, "email", it.lowercase(Locale.ROOT)) })
            statement.setString(6, profile.nationality)
            statement.setString(7, profile.source.name)
            statement.setArray(8, statement.connection.createArrayOf("text", profile.tags.toTypedArray()))
            statement.setBoolean(9, guest.isActive)
            statement.setTimestamp(10, Timestamp.from(guest.createdAt))
            statement.setTimestamp(11, Timestamp.from(guest.updatedAt))
        }
        jdbc.update(
            "INSERT INTO guest_common(id, accommodation_id, guest_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            guest.id,
            guest.accommodationId,
            guest.id,
            Timestamp.from(guest.createdAt),
            Timestamp.from(guest.updatedAt),
        )
        storeContact(guest)
    }

    override fun update(guest: Guest) {
        val editable =
            jdbc.queryForList(
                "SELECT id FROM guest_common WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL FOR UPDATE",
                String::class.java,
                guest.accommodationId,
                guest.id,
            )
        if (editable.isEmpty()) guestConflict("GUEST_IDENTITY_PURGED", "The personal data has been deleted; collect a new declaration")
        jdbc.update(
            "UPDATE guests SET phone_hash = ?, email_hash = ?, nationality = ?, source = ?, tags = ?, is_active = ?, " +
                "updated_at = ? WHERE accommodation_id = ? AND id = ?",
        ) { statement ->
            val profile = guest.profile
            // An overwritten contact holds placeholders that identify nobody: it keeps no hash to be found by.
            statement.setString(
                1,
                profile.phone?.takeUnless { guest.anonymised }?.let { protection.contactHash(guest.accommodationId, "phone", it) },
            )
            statement.setString(
                2,
                profile.email?.takeUnless { guest.anonymised }?.let {
                    protection.contactHash(guest.accommodationId, "email", it.lowercase(Locale.ROOT))
                },
            )
            statement.setString(3, profile.nationality)
            statement.setString(4, profile.source.name)
            statement.setArray(5, statement.connection.createArrayOf("text", profile.tags.toTypedArray()))
            statement.setBoolean(6, guest.isActive)
            statement.setTimestamp(7, Timestamp.from(guest.updatedAt))
            statement.setString(8, guest.accommodationId)
            statement.setString(9, guest.id)
        }
        storeContact(guest)
    }

    override fun fillNationality(
        accommodationId: String,
        id: String,
        nationality: String,
        now: Instant,
    ) {
        jdbc.update(
            "UPDATE guests SET nationality = ?, updated_at = ? WHERE accommodation_id = ? AND id = ? AND nationality IS NULL",
            nationality,
            Timestamp.from(now),
            accommodationId,
            id,
        )
    }

    private fun storeContact(guest: Guest) {
        val profile = guest.profile
        val sealed =
            protection.sealContact(
                guest.accommodationId,
                guest.id,
                GuestContact(profile.fullName, profile.phone, profile.email, profile.note),
            )
        jdbc.update(
            "INSERT INTO guest_sensitive(common_id, key_id, nonce, ciphertext) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT (common_id) DO UPDATE SET key_id = EXCLUDED.key_id, nonce = EXCLUDED.nonce, ciphertext = EXCLUDED.ciphertext",
            guest.id,
            sealed.keyId,
            sealed.nonce,
            sealed.ciphertext,
        )
        jdbc.update(
            "UPDATE guest_common SET purged_at = NULL, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            Timestamp.from(guest.updatedAt),
            guest.accommodationId,
            guest.id,
        )
    }

    private companion object {
        const val SELECT =
            "SELECT g.id, g.accommodation_id, g.code, g.phone_hash, g.email_hash, g.nationality, g.source, g.tags, " +
                "g.is_active, g.created_at, " +
                "g.updated_at, s.key_id, s.nonce, s.ciphertext, (c.purged_at IS NOT NULL) AS erased, " +
                "(c.anonymised_at IS NOT NULL AND c.purged_at IS NULL) AS anonymised FROM guests g " +
                "LEFT JOIN guest_common c ON c.id = g.id AND c.accommodation_id = g.accommodation_id " +
                "LEFT JOIN guest_sensitive s ON s.common_id = g.id"
    }

    private val rowMapper =
        RowMapper { row, _ ->
            @Suppress("UNCHECKED_CAST")
            val tags = (row.getArray("tags").array as Array<String>).toList()
            val contact =
                row.getString("key_id")?.let {
                    protection.openContact(
                        row.getString("accommodation_id"),
                        row.getString("id"),
                        SealedPersonalData(it, row.getString("nonce"), row.getString("ciphertext")),
                    )
                }
            Guest(
                row.getString("id"),
                row.getString("accommodation_id"),
                row.getString("code"),
                GuestProfile(
                    contact?.fullName.orEmpty(),
                    contact?.phone,
                    contact?.email,
                    row.getString("nationality"),
                    GuestSource.valueOf(row.getString("source")),
                    tags,
                    contact?.note,
                ),
                row.getBoolean("is_active"),
                row.getTimestamp("created_at").toInstant(),
                row.getTimestamp("updated_at").toInstant(),
                row.getBoolean("erased"),
                row.getBoolean("anonymised"),
            )
        }
}
