import { useState, useEffect, useRef, useCallback } from 'react';
import {
  getHandLandmarker,
  drawHandLandmarks,
  analyzeISLGesture,
  RecognizedISLSign,
} from '../services/handTracking';

export interface UseHandLandmarkerOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  enabled: boolean;
  onSignRecognized?: (sign: RecognizedISLSign) => void;
}

export interface UseHandLandmarkerResult {
  isModelLoading: boolean;
  modelError: string | null;
  isTrackingActive: boolean;
  handCount: number;
  detectedSign: RecognizedISLSign | null;
  statusMessage: string;
  holdProgress: number; // 0 to 6 frames
  candidateSignName: string | null;
  toggleTracking: () => void;
  stopTracking: () => void;
  resetSign: () => void;
}

export function useHandLandmarker({
  videoRef,
  canvasRef,
  enabled,
  onSignRecognized,
}: UseHandLandmarkerOptions): UseHandLandmarkerResult {
  const [isModelLoading, setIsModelLoading] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [isTrackingActive, setIsTrackingActive] = useState(enabled);
  const [handCount, setHandCount] = useState(0);
  const [detectedSign, setDetectedSign] = useState<RecognizedISLSign | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Initializing Hand Tracking...');
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [candidateSignName, setCandidateSignName] = useState<string | null>(null);

  const animFrameRef = useRef<number | null>(null);
  const lastProcessedTimeRef = useRef<number>(0);
  const lastRecognizedSignIdRef = useRef<string | null>(null);
  const signHoldCountRef = useRef<number>(0);

  const onSignRecognizedRef = useRef(onSignRecognized);
  onSignRecognizedRef.current = onSignRecognized;

  // Initialize MediaPipe model
  useEffect(() => {
    let isCancelled = false;

    async function initModel() {
      setIsModelLoading(true);
      setModelError(null);
      try {
        const landmarker = await getHandLandmarker();
        if (!isCancelled) {
          if (landmarker) {
            setIsModelLoading(false);
            setStatusMessage('Hand tracking model ready (Awaiting video frame)');
          } else {
            setIsModelLoading(false);
            setModelError('Could not initialize MediaPipe hand tracking model.');
            setStatusMessage('Hand tracking unavailable (Local geometric fallback ready)');
          }
        }
      } catch (err: any) {
        if (!isCancelled) {
          setIsModelLoading(false);
          setModelError(err?.message || 'Error loading hand tracking model.');
          setStatusMessage('Model loading error.');
        }
      }
    }

    initModel();

    return () => {
      isCancelled = true;
    };
  }, []);

  // Frame processing loop
  useEffect(() => {
    if (!isTrackingActive || isModelLoading || modelError) {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      // Clear canvas if tracking disabled
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        }
      }
      return;
    }

    let isSubscribed = true;

    async function processVideoFrame() {
      if (!isSubscribed) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState >= 2 && !video.paused) {
        // Sync canvas size with video display dimensions
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth || 640;
          canvas.height = video.videoHeight || 480;
        }

        const now = performance.now();
        // Throttle landmark detection to ~30-40 FPS for smooth performance without UI freezes
        if (now - lastProcessedTimeRef.current >= 28) {
          lastProcessedTimeRef.current = now;

          try {
            const landmarker = await getHandLandmarker();
            if (landmarker && isSubscribed) {
              const detectionResult = landmarker.detectForVideo(video, now);
              const ctx = canvas.getContext('2d');

              if (ctx) {
                if (detectionResult.landmarks && detectionResult.landmarks.length > 0) {
                  const detectedCount = detectionResult.landmarks.length;
                  setHandCount(detectedCount);

                  // Draw skeleton & landmark joints
                  drawHandLandmarks(ctx, detectionResult.landmarks, canvas.width, canvas.height);

                  // Analyze landmark sequences for validated ISL signs
                  const recognized = analyzeISLGesture(detectionResult.landmarks);

                  if (recognized) {
                    // Sign stability check across multiple consecutive frames (debounce)
                    setCandidateSignName(recognized.name);
                    if (lastRecognizedSignIdRef.current === recognized.id) {
                      signHoldCountRef.current += 1;
                      setHoldProgress(Math.min(signHoldCountRef.current, 6));
                      if (signHoldCountRef.current === 6) {
                        // Stabilized detection!
                        setDetectedSign(recognized);
                        setStatusMessage(`Recognized: ${recognized.name} (${Math.round(recognized.confidence * 100)}%)`);
                        if (onSignRecognizedRef.current) {
                          onSignRecognizedRef.current(recognized);
                        }
                      }
                    } else {
                      lastRecognizedSignIdRef.current = recognized.id;
                      signHoldCountRef.current = 1;
                      setHoldProgress(1);
                    }
                  } else {
                    lastRecognizedSignIdRef.current = null;
                    signHoldCountRef.current = 0;
                    setHoldProgress(0);
                    setCandidateSignName(null);
                    setStatusMessage(
                      detectedCount === 2
                        ? 'Tracking 2 hands (ISL Ready) · Waiting for sign match...'
                        : 'Tracking 1 hand · Sign in view'
                    );
                  }
                } else {
                  // No hands detected in frame
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  setHandCount(0);
                  lastRecognizedSignIdRef.current = null;
                  signHoldCountRef.current = 0;
                  setHoldProgress(0);
                  setCandidateSignName(null);
                  setStatusMessage('Ready · Place hands in camera frame to sign');
                }
              }
            }
          } catch (detErr) {
            console.warn('Frame detection step error', detErr);
          }
        }
      }

      if (isSubscribed) {
        animFrameRef.current = requestAnimationFrame(processVideoFrame);
      }
    }

    animFrameRef.current = requestAnimationFrame(processVideoFrame);

    return () => {
      isSubscribed = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    };
  }, [isTrackingActive, isModelLoading, modelError, videoRef, canvasRef]);

  const toggleTracking = useCallback(() => {
    setIsTrackingActive((prev) => !prev);
  }, []);

  const stopTracking = useCallback(() => {
    setIsTrackingActive(false);
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, [canvasRef]);

  const resetSign = useCallback(() => {
    setDetectedSign(null);
  }, []);

  return {
    isModelLoading,
    modelError,
    isTrackingActive,
    handCount,
    detectedSign,
    statusMessage,
    holdProgress,
    candidateSignName,
    toggleTracking,
    stopTracking,
    resetSign,
  };
}
