package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.SubmitTrialRequestCommand
import com.diid.stayflow.support.application.port.inbound.SubmitTrialRequestUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptcha
import com.diid.stayflow.support.application.port.outbound.TrialRequestCaptchaVerdict
import com.diid.stayflow.support.application.port.outbound.TrialRequestMail
import com.diid.stayflow.support.application.result.TrialRequestResult
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.exception.captchaFailed
import com.diid.stayflow.support.domain.exception.captchaUnavailable
import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository
import java.security.SecureRandom
import java.time.Clock
import java.util.UUID

/**
 * Public entry point: the website visitor has no identity, so no actor or permission is resolved here.
 * The captcha is verified before the transaction opens, since it calls the provider.
 * One submission at a time: an email or phone that already has an OPEN or CLAIMED request is refused without mailing
 * anyone, and the new code is checked against every stored one.
 * Once stored, the visitor gets a receipt and every active Agency hears about the open request, by mail and in the console.
 */
class SubmitTrialRequestService(
    private val work: SupportUnitOfWork,
    private val requests: TrialRequestRepository,
    private val clock: Clock,
    private val agencies: SupportAgencies,
    private val mail: TrialRequestMail,
    private val captcha: TrialRequestCaptcha,
    private val notices: SupportAgencyNotices,
) : SubmitTrialRequestUseCase {
    override fun execute(input: SubmitTrialRequestCommand): TrialRequestResult {
        val token = input.captchaToken?.trim().orEmpty()
        if (token.isEmpty()) captchaFailed()
        when (captcha.verify(token)) {
            TrialRequestCaptchaVerdict.PASSED -> Unit
            TrialRequestCaptchaVerdict.REJECTED -> captchaFailed()
            TrialRequestCaptchaVerdict.UNAVAILABLE -> captchaUnavailable()
        }
        return work.execute {
            requests.lockSubmissions()
            val submitted =
                TrialRequest.submit(
                    UUID.randomUUID().toString(),
                    freeCode(),
                    input.fullName,
                    input.phone,
                    input.email,
                    input.need,
                    input.note,
                    input.language,
                    clock.instant(),
                )
            if (requests.findActive(TrialRequest.emailKey(submitted.email), submitted.phoneKey) != null) {
                conflict("This email or phone already has a trial request in progress", "SUPPORT_TRIAL_DUPLICATE")
            }
            val request = requests.save(submitted)
            mail.received(request)
            val contacts = agencies.contacts(null)
            mail.announced(request, contacts)
            notices.trialSubmitted(request, contacts.map { it.id }.toSet())
            request.toResult()
        }
    }

    /** A code no stored request uses; drawn again on a repeat, which the submission lock keeps race-free. */
    private fun freeCode() =
        generateSequence { code() }.take(CODE_ATTEMPTS).firstOrNull { !requests.codeExists(it) }
            ?: error("No free trial request code after $CODE_ATTEMPTS attempts")

    /** Short enough to read over the phone, such as `TR-43YN`; the alphabet skips 0/O and 1/I. */
    private fun code() = "TR-" + (1..CODE_LENGTH).map { ALPHABET[random.nextInt(ALPHABET.length)] }.joinToString("")

    private companion object {
        const val ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
        const val CODE_LENGTH = 4
        const val CODE_ATTEMPTS = 20
        val random = SecureRandom()
    }
}
