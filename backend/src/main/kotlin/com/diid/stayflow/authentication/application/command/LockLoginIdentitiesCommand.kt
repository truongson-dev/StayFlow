package com.diid.stayflow.authentication.application.command

import com.diid.stayflow.authentication.application.query.ReadActorContextQuery

/** Complete lock set, acquired before any organization, profile, authorization or session row. */
data class LockLoginIdentitiesCommand(
    val accounts: List<ReadActorContextQuery> = emptyList(),
    val emails: List<String> = emptyList(),
)
