package com.diid.stayflow.authorization.application.command

data class ChangeAdminAccessCommand(
    val accountId: String,
    val expectedRevision: Long,
    val permissionCodes: Set<String> = emptySet(),
    val templateCode: String? = null,
)

data class SaveAdminTemplateCommand(
    val code: String,
    val name: String,
    val description: String?,
    val active: Boolean,
    val permissionCodes: Set<String>,
    val expectedRevision: Long?,
)
