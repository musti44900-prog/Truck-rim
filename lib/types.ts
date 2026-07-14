export interface Truck {
  id: string;
  make: string;
  model: string;
  year: number;
  // Trim was removed from the user-facing selector because it doesn't affect
  // rim compatibility in our catalog. It's still optional on the type so
  // existing catalog rows can carry the "2019+" generation label for display.
  trim?: string;
  boltPattern?: string;
  wheelSize?: string;
}

export interface Rim {
  id: string;
  name: string;
  brand: string;
  // Face-on (head-on) product photo. This is the one composited onto the
  // truck's wheel because it needs no perspective correction.
  imageUrl: string;
  // Additional manufacturer photos of the same rim from other angles
  // (3/4 hero shot, side, back). Used for the catalog gallery so customers
  // can see what the rim looks like from multiple angles before buying.
  alternateImages?: string[];
  compatibleTruckIds: string[];
  amazonUrl: string;
  size?: string;
  specs?: string;
  price?: string;
}

export interface WheelPosition {
  x: number;
  y: number;
  // Wheel is modeled as an ellipse so that wheels seen at an angle (3/4 view)
  // can be marked with the correct foreshortening. For a pure side-view photo
  // rx === ry and the ellipse collapses to a circle.
  rx: number;
  ry: number;
  // Clockwise rotation in degrees applied to the rim image, used to:
  // - line up lug nuts / valve stem with the truck's wheel orientation
  // - correct rim product photos that were shot slightly tilted
  rotation?: number;
}

// Elliptical region of the rim product photo that traces ONLY the rim's metal
// front face. Lets us cut out the visible side/barrel of a 3/4-angle product
// shot, then unwarp the ellipse into a perfect face-on circle before placing
// it on the truck's wheel.
export interface RimCrop {
  cx: number;       // ellipse center in source image natural coords
  cy: number;
  rx: number;       // half-axes in source image natural coords
  ry: number;
  rotation?: number; // degrees, clockwise tilt of the ellipse axes
}

export interface PreviewConfig {
  frontWheel: WheelPosition;
  rearWheel: WheelPosition;
  // Rim radius as a fraction of the marker radius. The remaining outer ring
  // is the user's actual tire rubber, so the rim sits *inside* the tire.
  tireRatio?: number;
  // Ellipse traced over the rim photo's front face. When set, the compositor
  // unwarps this ellipse into a circle and masks out everything outside it,
  // so 3/4-angle product photos look as if shot face-on.
  rimCrop?: RimCrop;
}

// Auto-detected wheel region. Coordinates are in the truck image's natural
// pixel space. `mask` is an optional pre-rendered binary PNG data URL that an
// AI inpainting/editing model can use directly (white = repaint, black = keep).
export interface DetectedWheel {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation?: number;
  confidence: number; // 0..1
}

export interface WheelDetection {
  imageWidth: number;
  imageHeight: number;
  front: DetectedWheel;
  rear: DetectedWheel;
  maskDataUrl?: string;
  source: 'heuristic' | 'cv-api' | 'manual';
}

export interface AppState {
  uploadedImage?: string;
  selectedTruck?: Truck;
  selectedRim?: Rim;
  wheelPositions?: PreviewConfig;
  detection?: WheelDetection;
  previewImage?: string;
}
