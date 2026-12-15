import React from 'react';
import type { StudioAuroraPalette, StudioSurfaceTheme } from '../types/endToEnd';

interface EempAuroraBackdropProps {
  surfaceTheme: StudioSurfaceTheme;
  auroraPalette: StudioAuroraPalette;
  auroraMotion: boolean;
  glassEnabled: boolean;
}

/**
 * Disabled multi-color aurora wash to preserve EEMP's disciplined two-color brand
 * across crisp Dark and Light themes.
 */
export const EempAuroraBackdrop: React.FC<EempAuroraBackdropProps> = () => {
  return null;
};
