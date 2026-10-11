package com.diid.stayflow.billing.adapter.inbound.web.mapper

import com.diid.stayflow.billing.adapter.inbound.web.response.BookingFoliosResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.FolioAccountResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.FolioCoverResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.ReceivablePartiesResponse
import com.diid.stayflow.billing.adapter.inbound.web.response.ReceivablePartyResponse
import com.diid.stayflow.billing.application.result.BookingFoliosResult
import com.diid.stayflow.billing.application.result.ReceivablePartyResult

internal fun BookingFoliosResult.response() =
    BookingFoliosResponse(
        mode,
        folios.map { account ->
            FolioAccountResponse(account.folio.response(), account.rooms.map { FolioCoverResponse(it.reservationId, it.kinds) })
        },
    )

internal fun List<ReceivablePartyResult>.response() =
    ReceivablePartiesResponse(map { ReceivablePartyResponse(it.name, it.contactName, it.contactPhone, it.contactEmail, it.remaining) })
