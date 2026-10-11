package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceJob
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceQueue
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcReservationInvoiceQueue(
    private val jdbc: JdbcTemplate,
) : ReservationInvoiceQueue {
    override fun enqueue(
        job: ReservationInvoiceJob,
        now: Instant,
    ) {
        jdbc.update(
            "insert into reservation_invoice_jobs(accommodation_id,folio_id,buyer_name,vat_percent,next_attempt_at,created_at) " +
                "values (?,?,?,?,?,?) on conflict (accommodation_id,folio_id) do nothing",
            job.accommodationId,
            job.folioId,
            job.buyerName,
            job.vat.percent,
            Timestamp.from(now),
            Timestamp.from(now),
        )
    }

    override fun next(now: Instant): ReservationInvoiceJob? =
        jdbc
            .query(
                "select accommodation_id,folio_id,buyer_name,vat_percent,attempts " +
                    "from reservation_invoice_jobs " +
                    "where next_attempt_at<=? order by next_attempt_at,folio_id limit 1 for update skip locked",
                { row, _ ->
                    ReservationInvoiceJob(
                        row.getString("accommodation_id"),
                        row.getString("folio_id"),
                        row.getString("buyer_name"),
                        CheckoutDraftVat(row.getObject("vat_percent", Int::class.javaObjectType)),
                        row.getInt("attempts"),
                    )
                },
                Timestamp.from(now),
            ).singleOrNull()

    override fun complete(job: ReservationInvoiceJob) {
        jdbc.update(
            "delete from reservation_invoice_jobs where accommodation_id=? and folio_id=?",
            job.accommodationId,
            job.folioId,
        )
    }

    override fun retry(
        job: ReservationInvoiceJob,
        at: Instant,
    ) {
        jdbc.update(
            "update reservation_invoice_jobs set attempts=least(attempts+1,1000000),next_attempt_at=? " +
                "where accommodation_id=? and folio_id=?",
            Timestamp.from(at),
            job.accommodationId,
            job.folioId,
        )
    }
}
