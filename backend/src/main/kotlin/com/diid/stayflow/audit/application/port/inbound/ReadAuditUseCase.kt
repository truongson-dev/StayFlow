package com.diid.stayflow.audit.application.port.inbound

import com.diid.stayflow.audit.application.query.AuditListQuery
import com.diid.stayflow.audit.application.result.AuditCatalogResult
import com.diid.stayflow.audit.application.result.AuditEventResult
import com.diid.stayflow.audit.application.result.AuditPageResult

interface ReadAuditUseCase {
    fun list(query: AuditListQuery): AuditPageResult

    fun detail(
        accommodationId: String,
        id: String,
    ): AuditEventResult

    fun catalog(accommodationId: String): AuditCatalogResult
}
