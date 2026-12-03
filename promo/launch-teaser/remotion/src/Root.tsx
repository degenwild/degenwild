import React from 'react';
import { Composition } from 'remotion';
import { Teaser, TOTAL } from './Teaser';
import { FPS } from './fx';

export const Root: React.FC = () => (
  <>
    <Composition id="Teaser" component={Teaser} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="TeaserVertical" component={Teaser} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
  </>
);
