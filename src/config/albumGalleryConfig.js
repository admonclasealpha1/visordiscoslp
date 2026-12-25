export const galleryConfig = {
  perspective: 1200,
  // Base size of square cover
  coverSizeDesktop: 340,
  coverSizeMobile: 260,
  albumThickness: 30,

  // Visible gap between projected album edges (CSS pixels)
  compactGap: 10,
  expandedGap: 24,

  // Rotation / depth
  maxRotation: 62, // degrees away from spine at edges when expanded
  depthFactor: 26,
  compactDepthFactor: 3,
  centerDip: 8,

  // Gesture
  dragSensitivity: 1,
  pinchSensitivity: 0.0045, // expansion delta per px of pinch distance change
  wheelScrollSensitivity: 0.35,
  wheelZoomSensitivity: 0.0012,

  // Inertia
  friction: 0.94,
  minVelocity: 0.08,
  velocityScale: 0.28,

  // Animation
  snapDuration: 0.35,

  // Render window
  visibleBuffer: 7,

  // Limits
  minExpansion: 0,
  maxExpansion: 1
}
