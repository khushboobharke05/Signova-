import { useState, useEffect, useRef, useCallback } from 'react';

export type DeviceStatus =
  | 'uninitialized'
  | 'requesting'
  | 'ready'
  | 'disabled'
  | 'muted'
  | 'error'
  | 'denied'
  | 'unsupported';

export type PermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported' | 'unknown';

export interface DeviceError {
  name: string;
  message: string;
  raw: string;
  timestamp: string;
}

export interface VideoElementDiagnostics {
  hasSrcObject: boolean;
  videoWidth: number;
  videoHeight: number;
  readyState: number;
  playState: 'uninitialized' | 'playing' | 'paused' | 'error';
  playError: string | null;
}

export interface UseUserMediaResult {
  // Streams
  stream: MediaStream | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  setVideoRefCallback: (node: HTMLVideoElement | null) => void;

  // Camera State & Diagnostics
  cameraOn: boolean;
  cameraStatus: DeviceStatus;
  cameraPermission: PermissionState;
  cameraError: DeviceError | null;

  // Microphone State & Diagnostics
  micOn: boolean;
  micStatus: DeviceStatus;
  micPermission: PermissionState;
  micError: DeviceError | null;
  hasAudioActivity: boolean;
  audioLevel: number;

  // Video Element Diagnostics
  videoDiagnostics: VideoElementDiagnostics;

  // API Availability
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;

  // Actions
  toggleCamera: () => void;
  toggleMic: () => void;
  requestCamera: () => Promise<void>;
  requestMicrophone: () => Promise<void>;
  retryAll: () => Promise<void>;
  stopAllTracks: () => void;
}

export function useUserMedia(
  initialCamera: boolean = true,
  initialMic: boolean = true
): UseUserMediaResult {
  // Hardware availability check
  const hasMediaDevices =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices !== 'undefined';
  const hasGetUserMedia =
    hasMediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';

  // Permission states (queried dynamically from browser)
  const [cameraPermission, setCameraPermission] = useState<PermissionState>('unknown');
  const [micPermission, setMicPermission] = useState<PermissionState>('unknown');

  // Device statuses: start as 'uninitialized' (never show ready unless actually initialized)
  const [cameraStatus, setCameraStatus] = useState<DeviceStatus>('uninitialized');
  const [micStatus, setMicStatus] = useState<DeviceStatus>('uninitialized');

  // Separated errors with exact browser diagnostic messages
  const [cameraError, setCameraError] = useState<DeviceError | null>(null);
  const [micError, setMicError] = useState<DeviceError | null>(null);

  // User toggles
  const [cameraOn, setCameraOn] = useState(initialCamera);
  const [micOn, setMicOn] = useState(initialMic);

  // Audio activity & level
  const [hasAudioActivity, setHasAudioActivity] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  // Combined stream
  const [stream, setStream] = useState<MediaStream | null>(null);

  // Video Element Diagnostics
  const [videoDiagnostics, setVideoDiagnostics] = useState<VideoElementDiagnostics>({
    hasSrcObject: false,
    videoWidth: 0,
    videoHeight: 0,
    readyState: 0,
    playState: 'uninitialized',
    playError: null,
  });

  // Internal lifecycle refs
  const isMountedRef = useRef<boolean>(true);
  const sessionTokenRef = useRef<number>(0);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const audioTrackRef = useRef<MediaStreamTrack | null>(null);
  const combinedStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // 1. Inspect Camera & Microphone permissions separately
  const inspectPermissions = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.permissions || !navigator.permissions.query) {
      if (isMountedRef.current) {
        setCameraPermission('unsupported');
        setMicPermission('unsupported');
      }
      return;
    }

    try {
      const camStatus = await navigator.permissions.query({ name: 'camera' as any });
      if (isMountedRef.current) {
        setCameraPermission(camStatus.state as PermissionState);
      }
      camStatus.onchange = () => {
        if (isMountedRef.current) {
          setCameraPermission(camStatus.state as PermissionState);
        }
      };
    } catch (e) {
      if (isMountedRef.current) setCameraPermission('unknown');
    }

    try {
      const micStat = await navigator.permissions.query({ name: 'microphone' as any });
      if (isMountedRef.current) {
        setMicPermission(micStat.state as PermissionState);
      }
      micStat.onchange = () => {
        if (isMountedRef.current) {
          setMicPermission(micStat.state as PermissionState);
        }
      };
    } catch (e) {
      if (isMountedRef.current) setMicPermission('unknown');
    }
  }, []);

  // 4. Attach stream to HTML video element & 5. Verify video.play()
  const attachStreamToVideo = useCallback((mediaStream: MediaStream | null) => {
    const video = videoElementRef.current;
    if (!video) {
      if (isMountedRef.current) {
        setVideoDiagnostics((prev) => ({
          ...prev,
          hasSrcObject: false,
          playState: 'uninitialized',
        }));
      }
      return;
    }

    if (!mediaStream || mediaStream.getVideoTracks().length === 0) {
      if (video.srcObject) {
        video.srcObject = null;
      }
      if (isMountedRef.current) {
        setVideoDiagnostics((prev) => ({
          ...prev,
          hasSrcObject: false,
          playState: 'paused',
        }));
      }
      return;
    }

    // Attach stream to HTML video element
    if (video.srcObject !== mediaStream) {
      video.srcObject = mediaStream;
    }

    if (isMountedRef.current) {
      setVideoDiagnostics((prev) => ({
        ...prev,
        hasSrcObject: true,
        readyState: video.readyState,
      }));
    }

    // Trigger video.play() and handle promise resolution
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          if (isMountedRef.current) {
            setVideoDiagnostics({
              hasSrcObject: true,
              videoWidth: video.videoWidth,
              videoHeight: video.videoHeight,
              readyState: video.readyState,
              playState: 'playing',
              playError: null,
            });
          }
        })
        .catch((err: any) => {
          // Play was interrupted or aborted (common when switching tracks)
          if (err.name !== 'AbortError' && isMountedRef.current) {
            console.warn('HTML video.play() failed:', err);
            setVideoDiagnostics((prev) => ({
              ...prev,
              hasSrcObject: true,
              readyState: video.readyState,
              playState: 'error',
              playError: `${err.name}: ${err.message}`,
            }));
          }
        });
    }
  }, []);

  // Sync combined stream containing all live tracks
  const updateCombinedStream = useCallback(() => {
    if (!isMountedRef.current) return;

    const newStream = new MediaStream();
    if (videoTrackRef.current && videoTrackRef.current.readyState === 'live') {
      newStream.addTrack(videoTrackRef.current);
    }
    if (audioTrackRef.current && audioTrackRef.current.readyState === 'live') {
      newStream.addTrack(audioTrackRef.current);
    }

    combinedStreamRef.current = newStream;
    setStream(newStream);

    // Attach to video element
    attachStreamToVideo(newStream);
  }, [attachStreamToVideo]);

  // Callback ref for the video element to guarantee stream attachment on mount
  const setVideoRefCallback = useCallback(
    (node: HTMLVideoElement | null) => {
      videoElementRef.current = node;
      if (node) {
        node.onloadedmetadata = () => {
          if (isMountedRef.current) {
            setVideoDiagnostics((prev) => ({
              ...prev,
              videoWidth: node.videoWidth,
              videoHeight: node.videoHeight,
              readyState: node.readyState,
            }));
            node.play().catch(() => {});
          }
        };

        node.onplaying = () => {
          if (isMountedRef.current) {
            setVideoDiagnostics((prev) => ({
              ...prev,
              playState: 'playing',
              readyState: node.readyState,
              playError: null,
            }));
          }
        };

        node.onerror = () => {
          if (isMountedRef.current) {
            const err = node.error;
            setVideoDiagnostics((prev) => ({
              ...prev,
              playState: 'error',
              playError: err ? `Video Error ${err.code}: ${err.message}` : 'Video load error',
            }));
          }
        };

        if (combinedStreamRef.current) {
          attachStreamToVideo(combinedStreamRef.current);
        }
      }
    },
    [attachStreamToVideo]
  );

  // Stop all active media tracks and clean up resources
  const stopAllTracks = useCallback(() => {
    // Increment session token to invalidate any in-flight getUserMedia calls
    sessionTokenRef.current += 1;

    if (videoTrackRef.current) {
      try {
        videoTrackRef.current.onended = null;
        videoTrackRef.current.stop();
      } catch (e) {}
      videoTrackRef.current = null;
    }

    if (audioTrackRef.current) {
      try {
        audioTrackRef.current.onended = null;
        audioTrackRef.current.stop();
      } catch (e) {}
      audioTrackRef.current = null;
    }

    if (combinedStreamRef.current) {
      combinedStreamRef.current.getTracks().forEach((t) => {
        try {
          t.onended = null;
          t.stop();
        } catch (e) {}
      });
      combinedStreamRef.current = null;
    }

    if (videoElementRef.current) {
      try {
        videoElementRef.current.pause();
        videoElementRef.current.srcObject = null;
      } catch (e) {}
    }

    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try {
        audioContextRef.current.close();
      } catch (e) {}
      audioContextRef.current = null;
    }

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    if (isMountedRef.current) {
      setStream(null);
      setCameraStatus('uninitialized');
      setMicStatus('uninitialized');
      setHasAudioActivity(false);
      setAudioLevel(0);
      setVideoDiagnostics({
        hasSrcObject: false,
        videoWidth: 0,
        videoHeight: 0,
        readyState: 0,
        playState: 'uninitialized',
        playError: null,
      });
    }
  }, []);

  // Request fresh camera stream
  const requestCamera = useCallback(async () => {
    if (!hasGetUserMedia) {
      if (isMountedRef.current) {
        setCameraStatus('unsupported');
        setCameraError({
          name: 'NotSupportedError',
          message: 'navigator.mediaDevices.getUserMedia is unavailable in this environment.',
          raw: 'API missing',
          timestamp: new Date().toLocaleTimeString(),
        });
      }
      return;
    }

    // Stop existing video track if any
    if (videoTrackRef.current) {
      try {
        videoTrackRef.current.onended = null;
        videoTrackRef.current.stop();
      } catch (e) {}
      videoTrackRef.current = null;
    }

    const currentToken = sessionTokenRef.current;
    if (isMountedRef.current) {
      setCameraStatus('requesting');
      setCameraError(null);
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
      });

      // Stale check: if user left or token changed while getUserMedia was resolving
      if (!isMountedRef.current || sessionTokenRef.current !== currentToken) {
        camStream.getTracks().forEach((t) => {
          try { t.stop(); } catch (e) {}
        });
        return;
      }

      const videoTrack = camStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = true;
        videoTrackRef.current = videoTrack;

        setCameraOn(true);
        setCameraStatus('ready');
        setCameraPermission('granted');

        videoTrack.onended = () => {
          if (isMountedRef.current) {
            setCameraStatus('disabled');
          }
        };

        updateCombinedStream();
      } else {
        setCameraStatus('error');
      }
    } catch (err: any) {
      if (!isMountedRef.current || sessionTokenRef.current !== currentToken) return;

      console.warn('Camera request error:', err);
      const isDenied = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError';
      const isNotFound = err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError';
      const isBusy = err.name === 'NotReadableError' || err.name === 'TrackStartError';

      setCameraStatus(isDenied ? 'denied' : 'error');
      if (isDenied) setCameraPermission('denied');

      let descriptiveMsg = err.message || 'Browser failed to open camera.';
      if (isDenied) {
        descriptiveMsg = 'Camera permission was denied. Check browser site permissions or click Request Camera.';
      } else if (isNotFound) {
        descriptiveMsg = 'No camera device found on this system.';
      } else if (isBusy) {
        descriptiveMsg = 'Camera is currently in use by another application or tab.';
      }

      setCameraError({
        name: err.name || 'CameraError',
        message: descriptiveMsg,
        raw: err.toString(),
        timestamp: new Date().toLocaleTimeString(),
      });
      setCameraOn(false);
    }
  }, [hasGetUserMedia, updateCombinedStream]);

  // Request fresh microphone stream
  const requestMicrophone = useCallback(async () => {
    if (!hasGetUserMedia) {
      if (isMountedRef.current) {
        setMicStatus('unsupported');
        setMicError({
          name: 'NotSupportedError',
          message: 'Microphone access is unavailable in this environment.',
          raw: 'API missing',
          timestamp: new Date().toLocaleTimeString(),
        });
      }
      return;
    }

    // Stop existing audio track if any
    if (audioTrackRef.current) {
      try {
        audioTrackRef.current.onended = null;
        audioTrackRef.current.stop();
      } catch (e) {}
      audioTrackRef.current = null;
    }

    const currentToken = sessionTokenRef.current;
    if (isMountedRef.current) {
      setMicStatus('requesting');
      setMicError(null);
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // Stale check
      if (!isMountedRef.current || sessionTokenRef.current !== currentToken) {
        micStream.getTracks().forEach((t) => {
          try { t.stop(); } catch (e) {}
        });
        return;
      }

      const audioTrack = micStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = true;
        audioTrackRef.current = audioTrack;

        setMicOn(true);
        setMicStatus('ready');
        setMicPermission('granted');

        audioTrack.onended = () => {
          if (isMountedRef.current) {
            setMicStatus('muted');
          }
        };

        // Initialize AudioContext analyser for live volume
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
              audioContextRef.current.close().catch(() => {});
            }
            const audioCtx = new AudioCtx();
            audioContextRef.current = audioCtx;
            const source = audioCtx.createMediaStreamSource(micStream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            analyserRef.current = analyser;

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const checkVolume = () => {
              if (!isMountedRef.current) return;
              if (analyserRef.current && audioTrackRef.current?.enabled) {
                analyserRef.current.getByteFrequencyData(dataArray);
                let sum = 0;
                for (let i = 0; i < dataArray.length; i++) {
                  sum += dataArray[i];
                }
                const average = sum / dataArray.length;
                setAudioLevel(Math.round(average));
                setHasAudioActivity(average > 15);
              } else {
                setAudioLevel(0);
                setHasAudioActivity(false);
              }
              animFrameRef.current = requestAnimationFrame(checkVolume);
            };
            checkVolume();
          }
        } catch (audioErr) {
          console.warn('AudioContext setup error:', audioErr);
        }

        updateCombinedStream();
      } else {
        setMicStatus('error');
      }
    } catch (err: any) {
      if (!isMountedRef.current || sessionTokenRef.current !== currentToken) return;

      console.warn('Microphone request error:', err);
      const isDenied = err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError';
      const isNotFound = err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError';
      const isBusy = err.name === 'NotReadableError' || err.name === 'TrackStartError';

      setMicStatus(isDenied ? 'denied' : 'error');
      if (isDenied) setMicPermission('denied');

      let descriptiveMsg = err.message || 'Browser failed to open microphone.';
      if (isDenied) {
        descriptiveMsg = 'Microphone permission was denied. Check browser site permissions or click Request Microphone.';
      } else if (isNotFound) {
        descriptiveMsg = 'No microphone device found on this system.';
      } else if (isBusy) {
        descriptiveMsg = 'Microphone is currently in use by another application or tab.';
      }

      setMicError({
        name: err.name || 'MicrophoneError',
        message: descriptiveMsg,
        raw: err.toString(),
        timestamp: new Date().toLocaleTimeString(),
      });
      setMicOn(false);
    }
  }, [hasGetUserMedia, updateCombinedStream]);

  // Direct user click retry handler for all media
  const retryAll = useCallback(async () => {
    // Invalidate prior requests and clean up
    stopAllTracks();
    setCameraError(null);
    setMicError(null);
    await inspectPermissions();
    await Promise.all([requestCamera(), requestMicrophone()]);
  }, [stopAllTracks, inspectPermissions, requestCamera, requestMicrophone]);

  // Initial mount: inspect permissions and request fresh streams
  useEffect(() => {
    isMountedRef.current = true;
    inspectPermissions();
    requestCamera();
    requestMicrophone();

    return () => {
      isMountedRef.current = false;
      stopAllTracks();
    };
  }, []);

  // Toggle Camera Track
  const toggleCamera = useCallback(() => {
    if (videoTrackRef.current && videoTrackRef.current.readyState === 'live') {
      const nextState = !videoTrackRef.current.enabled;
      videoTrackRef.current.enabled = nextState;
      setCameraOn(nextState);
      setCameraStatus(nextState ? 'ready' : 'disabled');
      if (nextState) {
        attachStreamToVideo(combinedStreamRef.current);
      }
    } else {
      // If track was stopped or absent, request fresh camera stream
      requestCamera();
    }
  }, [attachStreamToVideo, requestCamera]);

  // Toggle Microphone Track
  const toggleMic = useCallback(() => {
    if (audioTrackRef.current && audioTrackRef.current.readyState === 'live') {
      const nextState = !audioTrackRef.current.enabled;
      audioTrackRef.current.enabled = nextState;
      setMicOn(nextState);
      setMicStatus(nextState ? 'ready' : 'muted');
    } else {
      // If track was stopped or absent, request fresh mic stream
      requestMicrophone();
    }
  }, [requestMicrophone]);

  return {
    stream,
    videoRef: videoElementRef,
    setVideoRefCallback,
    cameraOn,
    cameraStatus,
    cameraPermission,
    cameraError,
    micOn,
    micStatus,
    micPermission,
    micError,
    hasAudioActivity,
    audioLevel,
    videoDiagnostics,
    hasMediaDevices,
    hasGetUserMedia,
    toggleCamera,
    toggleMic,
    requestCamera,
    requestMicrophone,
    retryAll,
    stopAllTracks,
  };
}
