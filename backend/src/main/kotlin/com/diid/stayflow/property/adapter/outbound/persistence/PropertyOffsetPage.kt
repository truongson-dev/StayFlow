package com.diid.stayflow.property.adapter.outbound.persistence
import org.springframework.data.domain.Pageable
import org.springframework.data.domain.Sort

internal data class PropertyOffsetPage(
    private val start: Int,
    private val count: Int,
) : Pageable {
    override fun getPageNumber() = start / count

    override fun getPageSize() = count

    override fun getOffset() = start.toLong()

    override fun getSort() = Sort.unsorted()

    override fun next(): Pageable = copy(start = start + count)

    override fun previousOrFirst(): Pageable = copy(start = (start - count).coerceAtLeast(0))

    override fun first(): Pageable = copy(start = 0)

    override fun withPage(pageNumber: Int): Pageable = copy(start = pageNumber * count)

    override fun hasPrevious() = start > 0
}
