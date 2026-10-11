package com.diid.stayflow.authorization.application.service.mapper

import com.diid.stayflow.authorization.application.result.AdminTemplateResult
import com.diid.stayflow.authorization.domain.model.AdminPermissionTemplate

internal fun AdminPermissionTemplate.result() = AdminTemplateResult(code, name, description, active, permissionCodes, revision)
