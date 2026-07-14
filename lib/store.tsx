'use client';

import { createContext, useContext, useState, ReactNode } from 'react';
import { AppState, Truck, Rim, PreviewConfig, WheelDetection } from './types';

interface StoreContextValue extends AppState {
  setUploadedImage: (img: string | undefined) => void;
  setSelectedTruck: (truck: Truck | undefined) => void;
  setSelectedRim: (rim: Rim | undefined) => void;
  setWheelPositions: (positions: PreviewConfig | undefined) => void;
  setDetection: (detection: WheelDetection | undefined) => void;
  setPreviewImage: (img: string | undefined) => void;
  reset: () => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [uploadedImage, setUploadedImage] = useState<string | undefined>();
  const [selectedTruck, setSelectedTruck] = useState<Truck | undefined>();
  const [selectedRim, setSelectedRim] = useState<Rim | undefined>();
  const [wheelPositions, setWheelPositions] = useState<PreviewConfig | undefined>();
  const [detection, setDetection] = useState<WheelDetection | undefined>();
  const [previewImage, setPreviewImage] = useState<string | undefined>();

  const reset = () => {
    setUploadedImage(undefined);
    setSelectedTruck(undefined);
    setSelectedRim(undefined);
    setWheelPositions(undefined);
    setDetection(undefined);
    setPreviewImage(undefined);
  };

  return (
    <StoreContext.Provider
      value={{
        uploadedImage,
        selectedTruck,
        selectedRim,
        wheelPositions,
        detection,
        previewImage,
        setUploadedImage,
        setSelectedTruck,
        setSelectedRim,
        setWheelPositions,
        setDetection,
        setPreviewImage,
        reset,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
