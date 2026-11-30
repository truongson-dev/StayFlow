package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadPmsSyncStatusUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.PmsSyncStatusQuery
import com.diid.stayflow.property.application.result.PmsSyncStatusResult

/**
 * The catalog sync stamp is the hotel's one record of its last PMS import: every device sees the same last import,
 * whichever device made it. Whoever runs the hotel's PMS sync reads it, the daily reading or the onboarding, as the
 * extension arms DiAgent for a person who holds either, the hotel details read or not.
 */
class ReadPmsSyncStatusService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
) : ReadPmsSyncStatusUseCase {
    override fun execute(query: PmsSyncStatusQuery): PmsSyncStatusResult =
        work.execute {
            val sync =
                access
                    .requireAny(
                        query.actor,
                        query.accommodationId,
                        PropertyCapability.PMS_SYNC_REALTIME,
                        PropertyCapability.PMS_SYNC_ONBOARD,
                    ).pmsCatalogSync
            PmsSyncStatusResult(sync?.at, sync?.currency?.name)
        }
}
