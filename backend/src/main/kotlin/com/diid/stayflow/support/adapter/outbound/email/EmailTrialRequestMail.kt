package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.AfterCommitMailer
import com.diid.stayflow.shared.infrastructure.mail.MailLayout
import com.diid.stayflow.shared.infrastructure.mail.OutboundMail
import com.diid.stayflow.shared.infrastructure.mail.RenderedMail
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.domain.model.TrialRequest
import org.slf4j.LoggerFactory

/**
 * Lays each trial-request mail out as HTML with a plain-text alternative and hands it to the shared mailer, which sends it
 * after the request action commits. The claim and completion mails set Reply-To to the Agency, so the visitor's reply
 * reaches the Agency rather than the no-reply box.
 * One failed Agency announcement does not stop the others; logs never carry addresses or transport details.
 */
class EmailTrialRequestMail(
    private val mailer: AfterCommitMailer,
    private val contents: TrialRequestMailContents,
    private val layout: MailLayout,
) : TrialRequestMail {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun received(request: TrialRequest) = send(request.email, null, layout.render(contents.received(request)))

    override fun announced(
        request: TrialRequest,
        agencies: List<SupportAgencyContact>,
    ) {
        mailer.send(
            agencies.mapNotNull { agency ->
                try {
                    outbound(agency.email, null, layout.render(contents.announced(request, agency)))
                } catch (_: Exception) {
                    logger.warn("Trial request announcement to an Agency could not be built; the request stays open in the Console")
                    null
                }
            },
        )
    }

    override fun released(request: TrialRequest) = send(request.email, null, layout.render(contents.released(request)))

    override fun claimed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    ) = send(request.email, agency.email, layout.render(contents.claimed(request, agency)))

    override fun completed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    ) = send(request.email, agency.email, layout.render(contents.completed(request, agency)))

    override fun cancelled(request: TrialRequest) = send(request.email, null, layout.render(contents.cancelled(request)))

    private fun send(
        to: String,
        replyTo: String?,
        mail: RenderedMail,
    ) = mailer.send(outbound(to, replyTo, mail))

    private fun outbound(
        to: String,
        replyTo: String?,
        mail: RenderedMail,
    ) = OutboundMail(to, mail.subject, mail.text, mail.html, replyTo)
}
