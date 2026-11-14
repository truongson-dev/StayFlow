package com.diid.stayflow.foundation

/** Retry timing only. The session's existing monotonic lease remains the hard deadline. */
internal class VoiceHeartbeatRetry {
  private var backoffStep = 0
  private var notBefore = 0L

  fun reset() {
    backoffStep = 0
    notBefore = 0L
  }

  fun plan(now: Long, deadline: Long, retryAfterSeconds: String? = null): Long {
    val backoff = 1000L shl backoffStep
    backoffStep = (backoffStep + 1).coerceAtMost(3)
    val requested = retryAfterSeconds?.takeIf { it.matches(Regex("[0-9]+")) }?.let {
      (it.toLongOrNull() ?: Long.MAX_VALUE).coerceAtMost(Long.MAX_VALUE / 1000) * 1000
    } ?: 0L
    val remaining = (deadline - now).coerceAtLeast(0)
    val delay = maxOf(backoff, requested).coerceAtMost(remaining)
    notBefore = now + delay
    return delay
  }

  /** Credential rotation must not skip an outstanding Retry-After/backoff delay. */
  fun remainingDelay(now: Long): Long = (notBefore - now).coerceAtLeast(0)

  companion object {
    fun isTransient(status: Int): Boolean = status == 408 || status == 429 || status in 500..599
  }
}
