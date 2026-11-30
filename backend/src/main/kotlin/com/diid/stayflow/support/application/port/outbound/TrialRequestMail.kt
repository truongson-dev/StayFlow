package com.diid.stayflow.support.application.port.outbound

import com.diid.stayflow.support.domain.model.TrialRequest

/**
 * Mail about a free-trial request. Calls are made inside the caller's transaction and the mail leaves only after it commits.
 * Delivery is best effort: a failed or unconfigured transport never fails the request it reports.
 */
interface TrialRequestMail {
    /** Tells the visitor the registration arrived. */
    fun received(request: TrialRequest)

    /** Tells each Agency that the request waits in the open pool; each gets its own mail, so no Agency sees another's address. */
    fun announced(
        request: TrialRequest,
        agencies: List<SupportAgencyContact>,
    )

    /** Tells the visitor the Agency that held the request let go of it and that another will take it; nothing to do. */
    fun released(request: TrialRequest)

    /** Tells the visitor which Agency took the request and how to reach it; replies go to that Agency. */
    fun claimed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    )

    /** Tells the visitor the Agency has contacted them and closed the request; replies go to that Agency. */
    fun completed(
        request: TrialRequest,
        agency: SupportAgencyContact,
    )

    /** Tells the visitor the request was closed, worded for its cancel reason; the internal cancel note is never sent. */
    fun cancelled(request: TrialRequest)
}
