package com.diid.stayflow.authorization.application.query

import com.diid.stayflow.authorization.domain.model.AuthorizationActor

data class ViewStaffAccessQuery(
    val actor: AuthorizationActor,
    val accommodationId: String,
    val staffId: String,
)

data class ViewMyAccessQuery(
    val actor: AuthorizationActor,
    val accommodationId: String,
)

data class ViewChangesQuery(
    val actor: AuthorizationActor,
    val accommodationId: String,
    val staffId: String? = null,
    val cursor: String? = null,
    val size: Int = 20,
)
