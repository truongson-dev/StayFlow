package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.ReadCheckinLinkUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestDeclarationLinks
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.CheckinLinkQuery
import com.diid.stayflow.guest.application.result.CheckinLinkResult

class ReadCheckinLinkService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val links: GuestDeclarationLinks,
    private val boundary: GuestBoundary,
) : ReadCheckinLinkUseCase {
    override fun execute(query: CheckinLinkQuery): CheckinLinkResult =
        boundary.execute {
            val accommodation = work.execute { access.staff(query.accommodationId, GuestAccess.CHECKIN_GROUP_READ) }
            val link = links.render(accommodation.id)
            CheckinLinkResult(link.url)
        }
}
