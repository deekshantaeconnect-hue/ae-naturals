// src/components/DynamicAnalytics.tsx

'use client';

import { useEffect, useState } from 'react';
import { GoogleAnalytics, GoogleTagManager } from '@next/third-parties/google';
import { apiClient } from '@/lib/api-client';

interface AnalyticsConfig {
  enableGoogleAnalytics: boolean;
  googleAnalyticsMeasurementId?: string;
  enableGoogleTagManager: boolean;
  googleTagManagerContainerId?: string;
  // Clarity and Meta Pixel are handled by analytics.service.ts
}

export default function DynamicAnalytics() {
  const [config, setConfig] = useState<AnalyticsConfig | null>(null);

  useEffect(() => {
    const fetchAnalyticsConfig = async () => {
      try {
        const response = await apiClient.get('/storefront/analytics', {});
        const result = response.data;
        
        // Handles standard API response nesting (e.g. { data: { ... } }) or flat objects
        const analyticsData = result?.data || result;

        if (analyticsData) {
          setConfig(analyticsData);
        }
      } catch (err) {
        console.error('Error loading analytics config:', err);
      }
    };

    fetchAnalyticsConfig();
  }, []);

  if (!config) return null;

  return (
    <>
      {/* Google Tag Manager - Using @next/third-parties */}
      {config.enableGoogleTagManager && config.googleTagManagerContainerId && (
        <GoogleTagManager gtmId={config.googleTagManagerContainerId} />
      )}

      {/* Google Analytics 4 - Using @next/third-parties */}
      {config.enableGoogleAnalytics && config.googleAnalyticsMeasurementId && (
        <GoogleAnalytics gaId={config.googleAnalyticsMeasurementId} />
      )}

      {/* 
        Microsoft Clarity and Meta Pixel are initialized by analytics.service.ts
        They remain untouched and continue to work as before
      */}
    </>
  );
}