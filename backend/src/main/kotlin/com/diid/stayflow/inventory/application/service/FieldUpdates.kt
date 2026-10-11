package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.FieldUpdate

/** A sent PATCH field replaces (or clears) the stored value; an absent one keeps it. */
internal fun <T> FieldUpdate<T>?.or(stored: T): T = if (this == null) stored else value
