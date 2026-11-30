package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.result.CatalogResult

/**
 * The whole catalog as the signed-in caller, for another context's bulk flow. Runs the same list use cases as the
 * catalog screens, so the caller needs the same read permissions; failures leave as PropertyContextException.
 */
fun interface ListCatalogUseCase {
    fun execute(accommodationId: String): CatalogResult
}
