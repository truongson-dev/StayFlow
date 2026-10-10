package com.diid.stayflow.authorization.application.service

import com.diid.stayflow.authorization.application.command.SaveAdminTemplateCommand
import com.diid.stayflow.authorization.application.port.inbound.SaveAdminTemplateUseCase
import com.diid.stayflow.authorization.application.service.mapper.result
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailure
import com.diid.stayflow.authorization.domain.exception.AuthorizationFailureKind
import com.diid.stayflow.authorization.domain.model.AdminPermissionTemplate

class SaveAdminTemplateService(
    private val flow: AdminAccessWorkflow,
) : SaveAdminTemplateUseCase {
    override fun execute(command: SaveAdminTemplateCommand) =
        flow.work.execute {
            val actor = flow.require("admin.template.update", true)
            if (actor.actor.type !=
                com.diid.stayflow.authorization.domain.model.AdminActorType.ADMIN
            ) {
                throw AuthorizationFailure("PERMISSION_DENIED")
            }
            if (!command.code.matches(Regex("[A-Z][A-Z0-9_]{1,63}")) || command.name.isBlank() || command.name.length > 160 ||
                (command.description?.length ?: 0) > 2000
            ) {
                throw AuthorizationFailure("INVALID_INPUT", AuthorizationFailureKind.INVALID_INPUT)
            }
            flow.policy.requireCodes(command.permissionCodes, flow.repository.catalog())
            val old = flow.repository.template(command.code, true)
            if (old?.revision != command.expectedRevision ||
                old?.revision == Long.MAX_VALUE
            ) {
                throw AuthorizationFailure("TEMPLATE_REVISION_CONFLICT", AuthorizationFailureKind.CONFLICT)
            }
            val now = flow.clock.instant()
            val updated =
                AdminPermissionTemplate(
                    command.code,
                    command.name.trim(),
                    command.description,
                    command.active,
                    command.permissionCodes,
                    (old?.revision ?: -1) + 1,
                    old?.createdAt ?: now,
                    now,
                )
            flow.repository.saveTemplate(updated, command.expectedRevision)
            updated.result()
        }
}
