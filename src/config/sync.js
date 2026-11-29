export const SYNC_CONFIG = {
  debounceDelayMs: 1000,
  maxRetryAttempts: 3,
  backoffBaseMs: 1000,
  backoffMaxMs: 15000,
  jitterEnabled: true,
  compactionIntervalMs: 5 * 60 * 1000,
  staleDeviceFileRetentionMs: 14 * 24 * 60 * 60 * 1000,
  
  // Feature Flags
  featureFlags: {
    backgroundGmail: false, // Disabled due to client-side implicit flow limitations
    examParser: true,
    experimentalSync: true,
    singleWriterDeviceFiles: true
  }
};
