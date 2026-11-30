import { useEffect } from 'react';
import { observeClientErrors } from '@repo/shared/api';
import { readGuestOrigin } from '@/shared/platform';
import { createPwaConfig } from '../config';
import { pwaTelemetry } from '../providers';

/** Counts this tab's uncaught script errors and unhandled promise rejections. */
export function useClientErrorReporting() {
  useEffect(() => observeClientErrors(pwaTelemetry(createPwaConfig(readGuestOrigin()).apiBaseUrl), window), []);
}
