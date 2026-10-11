package com.diid.stayflow.shared.infrastructure.metrics

import io.micrometer.common.KeyValue
import io.micrometer.common.KeyValues
import org.springframework.http.server.observation.DefaultServerRequestObservationConvention
import org.springframework.http.server.observation.ServerRequestObservationContext

/**
 * Spring's `http.server.requests` tags plus `client`: the frontend app named by `X-StayFlow-Client`
 * (`extension`, `mobile`, `pwa`, `console`, else `other`). The build version in the header is deliberately not a tag.
 */
class ClientTagObservationConvention : DefaultServerRequestObservationConvention() {
    override fun getLowCardinalityKeyValues(context: ServerRequestObservationContext): KeyValues =
        super.getLowCardinalityKeyValues(context).and(KeyValue.of("client", ClientApp.of(context.carrier?.getHeader(ClientApp.HEADER))))
}
