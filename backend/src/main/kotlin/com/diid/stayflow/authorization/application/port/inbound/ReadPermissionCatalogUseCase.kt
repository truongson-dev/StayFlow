package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.result.PermissionResult

/** Internal catalog for platform configuration; HTTP callers must authorize their own management boundary. */
fun interface ReadPermissionCatalogUseCase {
    fun execute(): List<PermissionResult>
}
