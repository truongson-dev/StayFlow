package com.diid.stayflow.support.adapter.outbound.email

import com.diid.stayflow.shared.infrastructure.mail.MailContent
import com.diid.stayflow.shared.infrastructure.mail.MailDetail
import com.diid.stayflow.shared.infrastructure.mail.MailFooter
import com.diid.stayflow.shared.infrastructure.mail.MailIcon
import com.diid.stayflow.support.application.port.outbound.SupportAgencyContact
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestCancelReason
import org.springframework.context.MessageSource
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Words of each trial-request mail. The visitor reads the language the form was filled in; Agencies read Vietnamese.
 * The registration time is always Vietnam time and says so, since the visitor's own time zone is unknown.
 * [websiteUrl] is the public website root: the footer links to it, the completion mail to its app downloads and the
 * cancellation mail to its trial form.
 */
class TrialRequestMailContents(
    private val messages: MessageSource,
    consoleUrl: String,
    websiteUrl: String,
) {
    private val trialRequestsUrl = consoleUrl.trimEnd('/') + "/provider/trial-requests"
    private val website = websiteUrl.trimEnd('/') + "/"

    /** The receipt repeats what the visitor sent, including their optional note. */
    fun received(request: TrialRequest): MailContent {
        val locale = Locale.forLanguageTag(request.language)
        val text = { key: String, args: Array<Any>? -> message("received.$key", locale, args) }
        return MailContent(
            language = request.language,
            subject = text("subject", arrayOf(request.code)),
            preheader = text("preheader", null),
            tagline = message("brand.tagline", locale),
            badge = text("badge", null),
            heading = text("heading", null),
            paragraphs = listOf(message("greeting", locale, arrayOf(request.fullName)), text("body", null)),
            steps = steps(locale),
            reached = 1,
            section = text("section", null),
            details =
                listOfNotNull(
                    MailDetail(message("label.code", locale), request.code),
                    MailDetail(message("label.name", locale), request.fullName),
                    MailDetail(message("label.phone", locale), request.phone),
                    MailDetail(message("label.need", locale), request.need),
                    request.note?.let { MailDetail(message("label.note", locale), it) },
                    MailDetail(message("label.submitted", locale), submitted(request.createdAt, locale)),
                ),
            action = null,
            note = text("note", null),
            signature = signature(locale),
            footer = footer(locale, message("footer.automatic", locale), message("footer.ignore", locale)),
        )
    }

    /** The Agency that held the request let go of it: it waits for another, and the visitor need not register again. */
    fun released(request: TrialRequest): MailContent {
        val locale = Locale.forLanguageTag(request.language)
        val text = { key: String, args: Array<Any>? -> message("released.$key", locale, args) }
        return MailContent(
            language = request.language,
            subject = text("subject", arrayOf(request.code)),
            preheader = text("preheader", null),
            tagline = message("brand.tagline", locale),
            badge = text("badge", null),
            heading = text("heading", null),
            paragraphs = listOf(message("greeting", locale, arrayOf(request.fullName)), text("body", null)),
            steps = steps(locale),
            reached = 1,
            section = text("section", null),
            details = listOf(MailDetail(message("label.code", locale), request.code)),
            action = null,
            note = text("note", null),
            signature = signature(locale),
            footer = footer(locale, message("footer.automatic", locale)),
        )
    }

    fun claimed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    ) = agencyHandled("claimed", request, agency, reached = 2)

    /**
     * Every step is done: the Agency has guided the visitor through the trial and closed the request. The visitor may
     * have no account yet, so the mail offers the app downloads rather than a sign-in.
     */
    fun completed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    ) = agencyHandled("completed", request, agency, reached = 3, action = website + DOWNLOADS)

    /**
     * Without a tracker: the request stops rather than moving on. One short sentence says it is closed, the details name
     * the reason and a closing line says what to do next. It links to a new registration, except when the visitor asked
     * to stop; that mail only mentions registering again in its text.
     */
    fun cancelled(request: TrialRequest): MailContent {
        val reason = requireNotNull(request.cancelReason) { "A cancelled trial request mail needs its reason" }
        val locale = Locale.forLanguageTag(request.language)
        val text = { key: String, args: Array<Any>? -> message("cancelled.$key", locale, args) }
        // "Other" is explained only in the internal note, which never reaches the visitor, so it shows no reason row.
        val shownReason = reason.takeIf { it != TrialRequestCancelReason.OTHER }
        return MailContent(
            language = request.language,
            subject = text("subject", arrayOf(request.code)),
            preheader = text("preheader", arrayOf(request.code)),
            tagline = message("brand.tagline", locale),
            badge = text("badge", null),
            heading = text("heading", null),
            // The code stays in the details below, where a mail client cannot break it at its hyphen.
            paragraphs = listOf(message("greeting", locale, arrayOf(request.fullName)), text("body", null)),
            steps = emptyList(),
            reached = 0,
            section = text("section", null),
            details =
                listOfNotNull(
                    MailDetail(message("label.code", locale), request.code, MailIcon.CODE, strong = true),
                    shownReason?.let {
                        val label = message("label.reason", locale)
                        MailDetail(label, text("reason.${it.name}", null), MailIcon.REASON)
                    },
                ),
            action = (text("action", null) to website + TRIAL_FORM).takeIf { reason != TrialRequestCancelReason.NO_LONGER_NEEDED },
            note = text("note.${reason.name}", null),
            signature = signature(locale),
            footer = footer(locale, message("footer.automatic", locale)),
            closed = true,
        )
    }

    fun announced(
        request: TrialRequest,
        agency: SupportAgencyContact,
    ): MailContent {
        val text = { key: String, args: Array<Any>? -> message("announced.$key", AGENCY_LOCALE, args) }
        return MailContent(
            language = AGENCY_LOCALE.language,
            subject = text("subject", arrayOf(request.code)),
            preheader = text("preheader", arrayOf(request.fullName)),
            tagline = message("brand.tagline", AGENCY_LOCALE),
            badge = text("badge", null),
            heading = text("heading", null),
            paragraphs = listOf(text("greeting", arrayOf(agency.name)), text("body", null)),
            steps = emptyList(),
            reached = 0,
            section = text("section", null),
            // Contact details and the visitor's note stay in the Console, where the open pool and the holding Agency read them.
            details =
                listOf(
                    MailDetail(message("label.code", AGENCY_LOCALE), request.code),
                    MailDetail(message("label.name", AGENCY_LOCALE), request.fullName),
                    MailDetail(message("label.need", AGENCY_LOCALE), request.need),
                    MailDetail(message("label.submitted", AGENCY_LOCALE), submitted(request.createdAt, AGENCY_LOCALE)),
                ),
            action = text("action", null) to trialRequestsUrl,
            note = text("note", null),
            signature = signature(AGENCY_LOCALE),
            footer = footer(AGENCY_LOCALE, text("footer", null)),
        )
    }

    /** A visitor mail naming the Agency in charge and how to reach it. */
    private fun agencyHandled(
        stage: String,
        request: TrialRequest,
        agency: SupportAgencyContact,
        reached: Int,
        action: String? = null,
    ): MailContent {
        val locale = Locale.forLanguageTag(request.language)
        val text = { key: String, args: Array<Any>? -> message("$stage.$key", locale, args) }
        return MailContent(
            language = request.language,
            subject = text("subject", arrayOf(request.code)),
            preheader = text("preheader", arrayOf(agency.name)),
            tagline = message("brand.tagline", locale),
            badge = text("badge", null),
            heading = text("heading", null),
            paragraphs = listOf(message("greeting", locale, arrayOf(request.fullName)), text("body", arrayOf(agency.name))),
            steps = steps(locale),
            reached = reached,
            section = text("section", null),
            details =
                listOfNotNull(
                    MailDetail(message("label.agency", locale), agency.name),
                    agency.phone?.let { MailDetail(message("label.phone", locale), it) },
                    MailDetail(message("label.email", locale), agency.email),
                    MailDetail(message("label.code", locale), request.code),
                ),
            action = action?.let { text("action", null) to it },
            note = text("note", null),
            signature = signature(locale),
            // The Agency already works with the visitor, so the "did not register" notice no longer fits.
            footer = footer(locale),
        )
    }

    private fun steps(locale: Locale) = listOf("received", "claimed", "guided").map { message("step.$it", locale) }

    private fun signature(locale: Locale) = listOf(message("signature.closing", locale), message("signature.team", locale))

    private fun footer(
        locale: Locale,
        vararg notices: String,
    ) = MailFooter(
        notices = notices.toList(),
        website = message("footer.website", locale) to website,
        privacy = message("footer.privacy", locale) to website + message("footer.privacy-path", locale),
    )

    /** To the minute: seconds only add noise for the visitor. Korean writes the date year first. */
    private fun submitted(
        at: Instant,
        locale: Locale,
    ) = (if (locale.language == "ko") SUBMITTED_YEAR_FIRST else SUBMITTED).format(at.atZone(VIETNAM))

    private fun message(
        key: String,
        locale: Locale,
        args: Array<Any>? = null,
    ) = messages.getMessage("support.trial.mail.$key", args, locale)

    private companion object {
        val AGENCY_LOCALE: Locale = Locale.forLanguageTag("vi")
        val VIETNAM: ZoneId = ZoneId.of("Asia/Ho_Chi_Minh")

        // Vietnam has no daylight saving time, so the offset in the label never changes.
        val SUBMITTED: DateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm '(GMT+7)'")
        val SUBMITTED_YEAR_FIRST: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy.MM.dd HH:mm '(GMT+7)'")

        // Website paths under its root: the download band of the home page, and the trial form.
        const val DOWNLOADS = "#ung-dung"
        const val TRIAL_FORM = "dung-thu"
    }
}
