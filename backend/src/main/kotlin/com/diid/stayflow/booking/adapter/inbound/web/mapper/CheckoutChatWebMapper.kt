package com.diid.stayflow.booking.adapter.inbound.web.mapper

import com.diid.stayflow.booking.adapter.inbound.web.response.CheckoutChatResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.CheckoutReceptionistResponse
import com.diid.stayflow.booking.application.result.CheckoutChatResult

fun CheckoutChatResult.checkoutChatResponse() =
    CheckoutChatResponse(channelId, CheckoutReceptionistResponse(receptionist.id, receptionist.name), readOnly)
