package com.diid.stayflow.authentication.domain.service

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.SubjectType

/**
 * The Admin account is reachable only from the private admin network. Whether a request came from it is decided by the
 * edge adapter and handed in as [viaAdminNetwork]; the rule here never looks at HTTP. Every other account type is
 * unaffected. A refused request is answered like wrong credentials, so a public caller learns nothing about Admin accounts.
 */
class AdminNetworkPolicy {
    fun permits(
        type: SubjectType,
        viaAdminNetwork: Boolean,
    ): Boolean = type != SubjectType.ADMIN || viaAdminNetwork

    fun require(
        type: SubjectType,
        viaAdminNetwork: Boolean,
    ) {
        if (!permits(type, viaAdminNetwork)) throw IdentityAuthenticationException()
    }
}
