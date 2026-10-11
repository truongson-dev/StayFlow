package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.domain.exception.invalid

/** Shared page window rule for every Support listing: size 1..100 and an offset that fits an Int. */
internal fun paginationOffset(
    page: Int,
    size: Int,
): Int {
    if (page < 0 || size !in 1..100 || page.toLong() * size > Int.MAX_VALUE) invalid("Invalid pagination")
    return page * size
}
