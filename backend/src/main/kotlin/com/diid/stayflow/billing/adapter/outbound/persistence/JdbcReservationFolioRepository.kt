package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.domain.model.FolioReservation
import com.diid.stayflow.billing.domain.model.MoneyKind
import com.diid.stayflow.billing.domain.port.outbound.ReservationFolioRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class JdbcReservationFolioRepository(
    private val jdbc: JdbcTemplate,
) : ReservationFolioRepository {
    override fun membersForFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioReservation> {
        if (folioIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND folio_id = ANY (?) ORDER BY reservation_id, money_kind",
            MEMBER,
            accommodationId,
            folioIds.toTypedArray(),
        )
    }

    override fun find(
        accommodationId: String,
        reservationId: String,
        kind: MoneyKind,
    ): FolioReservation? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND reservation_id = ? AND money_kind = ?",
                MEMBER,
                accommodationId,
                reservationId,
                kind.name,
            ).singleOrNull()

    override fun forReservation(
        accommodationId: String,
        reservationId: String,
    ): List<FolioReservation> =
        jdbc.query("$SELECT WHERE accommodation_id = ? AND reservation_id = ? ORDER BY money_kind", MEMBER, accommodationId, reservationId)

    override fun members(
        accommodationId: String,
        folioId: String,
    ): List<FolioReservation> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND folio_id = ? ORDER BY reservation_id, money_kind",
            MEMBER,
            accommodationId,
            folioId,
        )

    override fun attach(member: FolioReservation) {
        jdbc.update(
            "INSERT INTO folio_reservations (accommodation_id, folio_id, reservation_id, money_kind) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT (reservation_id, money_kind, accommodation_id) DO NOTHING",
            member.accommodationId,
            member.folioId,
            member.reservationId,
            member.kind.name,
        )
    }

    override fun move(
        accommodationId: String,
        reservationId: String,
        kind: MoneyKind,
        folioId: String,
    ) {
        jdbc.update(
            "UPDATE folio_reservations SET folio_id = ? WHERE accommodation_id = ? AND reservation_id = ? AND money_kind = ?",
            folioId,
            accommodationId,
            reservationId,
            kind.name,
        )
    }

    private companion object {
        const val SELECT = "SELECT accommodation_id, folio_id, reservation_id, money_kind FROM folio_reservations"
        val MEMBER =
            RowMapper { r, _ ->
                FolioReservation(
                    r.getString("accommodation_id"),
                    r.getString("folio_id"),
                    r.getString("reservation_id"),
                    MoneyKind.valueOf(r.getString("money_kind")),
                )
            }
    }
}
