package com.diid.stayflow.notification.adapter.outbound.crosscontext

import com.diid.stayflow.authorization.application.port.inbound.AuthorizeAdminActionUseCase
import com.diid.stayflow.authorization.application.query.AuthorizationActorContext
import com.diid.stayflow.authorization.application.query.AuthorizeAdminActionQuery
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyPermissions

class AuthorizationNotificationAgencyPermissionsAdapter(
    private val authorize: AuthorizeAdminActionUseCase,
) : NotificationAgencyPermissions {
    override fun allows(
        agencyId: String,
        permission: String,
    ) = authorize.execute(AuthorizeAdminActionQuery(AuthorizationActorContext("AGENCY", agencyId), permission)).allowed
}
