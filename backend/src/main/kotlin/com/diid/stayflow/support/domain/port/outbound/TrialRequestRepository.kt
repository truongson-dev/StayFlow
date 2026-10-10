package com.diid.stayflow.support.domain.port.outbound

import com.diid.stayflow.support.domain.model.TrialRequest
import com.diid.stayflow.support.domain.model.TrialRequestFilter
import com.diid.stayflow.support.domain.model.TrialRequestStatus

interface TrialRequestRepository {
    /** Newest first. */
    fun list(
        filter: TrialRequestFilter,
        offset: Int,
        limit: Int,
    ): List<TrialRequest>

    /** IDs under exactly the same visibility predicate as list/count reads. */
    fun visibleIds(filter: TrialRequestFilter): Set<String>

    /** Counts all states under the same search/date/contact rules, independently of the selected state. */
    fun counts(filter: TrialRequestFilter): Map<TrialRequestStatus, Long>

    fun find(
        id: String,
        lock: Boolean = false,
    ): TrialRequest?

    fun save(request: TrialRequest): TrialRequest

    /** Serializes submissions until the transaction ends, so the duplicate check and the code check see every insert. */
    fun lockSubmissions()

    /** An OPEN or CLAIMED request with the [emailKey] or the [phoneKey] (see [TrialRequest.emailKey], [TrialRequest.phoneKey]). */
    fun findActive(
        emailKey: String,
        phoneKey: String,
    ): TrialRequest?

    fun codeExists(code: String): Boolean
}
