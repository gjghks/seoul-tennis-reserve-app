'use client';

import React from 'react';
import { precipitationKind } from '@/lib/utils/sky';
import { SunnyIcon } from './SunnyIcon';
import { RainyIcon } from './RainyIcon';
import { SnowyIcon } from './SnowyIcon';
import { CloudyIcon } from './CloudyIcon';
import { PartlyCloudyIcon } from './PartlyCloudyIcon';

export interface AnimatedWeatherIconProps {
  sky: string | null;
  rainfall: number | null;
  size?: number;
  className?: string;
}

export function AnimatedWeatherIcon({
  sky,
  rainfall,
  size = 24,
  className = '',
}: AnimatedWeatherIconProps) {
  const kind = precipitationKind(sky);
  const isRain = kind === 'rain' || (rainfall !== null && rainfall > 0);
  const isSnow = kind === 'snow';

  if (isSnow) {
    return <SnowyIcon size={size} className={className} />;
  }
  
  if (isRain) {
    return <RainyIcon size={size} className={className} />;
  }
  
  if (sky === '맑음') {
    return <SunnyIcon size={size} className={className} />;
  }
  
  if (sky === '구름많음') {
    return <PartlyCloudyIcon size={size} className={className} />;
  }
  
  // 하늘 상태를 모르면 흐린 것처럼 보이지 않게 아이콘을 그리지 않는다.
  if (!sky) return null;

  return <CloudyIcon size={size} className={className} />;
}
