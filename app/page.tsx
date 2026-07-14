'use client';

import { useEffect, useState } from 'react';
import { StoreProvider } from '@/lib/store';
import StepIndicator from '@/components/StepIndicator';
import LandingStep from '@/components/LandingStep';
import UploadStep from '@/components/UploadStep';
import TruckSelectStep from '@/components/TruckSelectStep';
import RimSelectStep from '@/components/RimSelectStep';
import AutoGenerateStep from '@/components/AutoGenerateStep';
import WheelPlacementStep from '@/components/WheelPlacementStep';
import ResultStep from '@/components/ResultStep';
import GarageStep from '@/components/GarageStep';

export type Step =
  | 'landing'
  | 'upload'
  | 'truck'
  | 'rim'
  | 'generate'
  | 'placement'
  | 'result'
  | 'garage';

// Customer-facing flow: no manual placement. The AI step (generate) handles
// detection + masking + compositing. Manual placement is exposed only as an
// advanced fallback for power users / debugging (visited via "?mode=advanced"
// or from a tiny link inside the generate step).
// The funnel is conceptually 4 steps; "result" shares its slot with "generate"
// (both represent the final "See It" stage) so the user always sees STEP X OF 4.
const STEPS: { id: Step; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'truck', label: 'Your Truck' },
  { id: 'rim', label: 'Pick Rim' },
  { id: 'generate', label: 'See It' },
];

export default function Home() {
  const [step, setStep] = useState<Step>('landing');
  const [advancedMode, setAdvancedMode] = useState(false);
  // Set when another screen wants the landing sign-in modal to open as soon
  // as the user lands there (e.g. "Sign In" inside the guest-garage banner).
  const [pendingSignIn, setPendingSignIn] = useState(false);

  // Allow power users to opt-in to manual placement via ?mode=advanced.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('mode') === 'advanced') {
      setAdvancedMode(true);
    }
  }, []);

  const goTo = (s: Step) => setStep(s);
  const requestSignIn = () => {
    setPendingSignIn(true);
    goTo('landing');
  };

  // Both 'placement' (advanced manual mode) and 'result' visually belong to the
  // final "See It" slot in the 4-step indicator.
  const indicatorStep: Step =
    step === 'placement' || step === 'result' ? 'generate' : step;

  // Landing + garage are full-bleed: no step indicator, no inner padding chrome.
  const isFullBleed = step === 'landing' || step === 'garage';

  return (
    <StoreProvider>
      {step === 'landing' ? (
        <LandingStep
          onStart={() => goTo('upload')}
          onGarage={() => goTo('garage')}
          autoOpenSignIn={pendingSignIn}
          onSignInHandled={() => setPendingSignIn(false)}
        />
      ) : (
        <div className={`max-w-6xl mx-auto px-5 sm:px-8 ${isFullBleed ? 'pt-6 pb-16' : 'pt-6 pb-16'}`}>
          {!isFullBleed && <StepIndicator steps={STEPS} current={indicatorStep} />}
          <div className={isFullBleed ? '' : 'mt-10'}>
            {step === 'upload' && <UploadStep onNext={() => goTo('truck')} />}
            {step === 'truck' && (
              <TruckSelectStep onBack={() => goTo('upload')} onNext={() => goTo('rim')} />
            )}
            {step === 'rim' && (
              <RimSelectStep onBack={() => goTo('truck')} onNext={() => goTo('generate')} />
            )}
            {step === 'generate' && (
              <AutoGenerateStep
                onBack={() => goTo('rim')}
                onNext={() => goTo('result')}
                onChangeRim={() => goTo('rim')}
                onChangePhoto={() => goTo('upload')}
                onAdvanced={advancedMode ? () => goTo('placement') : undefined}
              />
            )}
            {step === 'placement' && (
              <WheelPlacementStep onBack={() => goTo('generate')} onNext={() => goTo('result')} />
            )}
            {step === 'result' && (
              <ResultStep
                onBack={() => goTo(advancedMode ? 'placement' : 'generate')}
                onChangeRim={() => goTo('rim')}
                onRestart={() => goTo('upload')}
                onSaved={() => goTo('garage')}
              />
            )}
            {step === 'garage' && (
              <GarageStep
                onBack={() => goTo('landing')}
                onAdd={() => goTo('upload')}
                onSignIn={requestSignIn}
              />
            )}
          </div>
          {advancedMode && (
            <p className="mt-8 text-center text-[10px] uppercase tracking-wider text-zinc-600">
              Advanced mode enabled
            </p>
          )}
        </div>
      )}
    </StoreProvider>
  );
}
