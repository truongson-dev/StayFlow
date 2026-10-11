package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftJob
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcCheckoutDraftQueue(
    private val jdbc: JdbcTemplate,
) : CheckoutDraftQueue {
    override fun enqueue(
        command: CreateCheckoutDraftCommand,
        now: Instant,
    ) {
        val vat = requireNotNull(command.capturedVat) { "Checkout VAT policy must be captured before enqueue" }
        jdbc.update(
            "insert into checkout_invoice_jobs(accommodation_id,booking_id,buyer_name,vat_percent,next_attempt_at,created_at) " +
                "values (?,?,?,?,?,?) on conflict (accommodation_id,booking_id) do nothing",
            command.accommodationId,
            command.bookingId,
            command.buyerName,
            vat.percent,
            Timestamp.from(now),
            Timestamp.from(now),
        )
    }

    override fun capturedVat(
        accommodationId: String,
        bookingId: String,
    ): CheckoutDraftVat? =
        jdbc
            .query(
                "select vat_percent from checkout_invoice_jobs where accommodation_id=? and booking_id=?",
                { row, _ -> CheckoutDraftVat(row.getObject("vat_percent", Int::class.javaObjectType)) },
                accommodationId,
                bookingId,
            ).singleOrNull()

    override fun next(now: Instant): CheckoutDraftJob? =
        jdbc
            .query(
                "select accommodation_id,booking_id,buyer_name,vat_percent,attempts from checkout_invoice_jobs " +
                    "where next_attempt_at<=? order by next_attempt_at,booking_id limit 1 for update skip locked",
                { row, _ ->
                    CheckoutDraftJob(
                        CreateCheckoutDraftCommand(
                            row.getString("accommodation_id"),
                            row.getString("booking_id"),
                            row.getString("buyer_name"),
                            CheckoutDraftVat(row.getObject("vat_percent", Int::class.javaObjectType)),
                        ),
                        row.getInt("attempts"),
                    )
                },
                Timestamp.from(now),
            ).singleOrNull()

    override fun complete(job: CheckoutDraftJob) {
        jdbc.update(
            "delete from checkout_invoice_jobs where accommodation_id=? and booking_id=?",
            job.command.accommodationId,
            job.command.bookingId,
        )
    }

    override fun retry(
        job: CheckoutDraftJob,
        nextAttemptAt: Instant,
    ) {
        jdbc.update(
            "update checkout_invoice_jobs set attempts=least(attempts+1,1000000),next_attempt_at=? where accommodation_id=? and booking_id=?",
            Timestamp.from(nextAttemptAt),
            job.command.accommodationId,
            job.command.bookingId,
        )
    }
}
