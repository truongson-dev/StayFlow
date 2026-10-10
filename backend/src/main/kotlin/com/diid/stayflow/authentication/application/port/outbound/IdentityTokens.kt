package com.diid.stayflow.authentication.application.port.outbound

import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.model.VerifiedAccessGrant

/**
 * Signs tokens and reads them only after verifying their authenticity.
 * Adapters validate signatures and claims; the application still checks account, session or reservation state.
 */
interface IdentityTokens {
    fun issueAccess(grant: AccessGrant): String

    fun readAccess(token: String): VerifiedAccessGrant
}
