import { useState, useEffect, useRef, useCallback } from 'react';
import {
  SpeechRecognitionInstance,
  SpeechRecognitionEvent,
  SpeechRecognitionErrorEvent,
} from '../types/speech';

export type SpeechRecognitionState =
  | 'unsupported'
  | 'idle'
  | 'starting'
  | 'listening'
  | 'processing'
  | 'error'
  | 'stopped';

export interface SpeechError {
  code: string;
  message: string;
  raw: string;
  timestamp: string;
}

export interface UseSpeechToTextOptions {
  language: 'en' | 'hi';
  onTranscriptFinalized?: (text: string, lang: 'en' | 'hi') => void;
}

export interface UseSpeechToTextResult {
  // Support & Status
  isSupported: boolean;
  constructorType: 'standard' | 'webkit' | 'none';
  state: SpeechRecognitionState;
  isListening: boolean;

  // Real-time Captions
  currentInterim: string;
  lastFinalizedText: string;

  // Errors & Diagnostics
  error: SpeechError | null;
  lastEvent: string;
  lastEventTime: string;

  // Actions (Direct User Gestures)
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
  clearError: () => void;
}

export function useSpeechToText({
  language,
  onTranscriptFinalized,
}: UseSpeechToTextOptions): UseSpeechToTextResult {
  // 7. Check whether SpeechRecognition or webkitSpeechRecognition is supported
  const getSpeechConstructor = useCallback(() => {
    if (typeof window === 'undefined') return { constructor: null, type: 'none' as const };
    if (window.SpeechRecognition) {
      return { constructor: window.SpeechRecognition, type: 'standard' as const };
    }
    if ((window as any).webkitSpeechRecognition) {
      return { constructor: (window as any).webkitSpeechRecognition, type: 'webkit' as const };
    }
    return { constructor: null, type: 'none' as const };
  }, []);

  const { constructor: SpeechConstructor, type: constructorType } = getSpeechConstructor();
  const isSupported = !!SpeechConstructor;

  // Speech State (Do not show listening/ready until actually started)
  const [state, setState] = useState<SpeechRecognitionState>(isSupported ? 'idle' : 'unsupported');
  const [currentInterim, setCurrentInterim] = useState('');
  const [lastFinalizedText, setLastFinalizedText] = useState('');
  const [error, setError] = useState<SpeechError | null>(null);
  const [lastEvent, setLastEvent] = useState<string>('idle');
  const [lastEventTime, setLastEventTime] = useState<string>('');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onFinalRef = useRef(onTranscriptFinalized);
  onFinalRef.current = onTranscriptFinalized;
  const isUserIntendingListen = useRef<boolean>(false);

  // Initialize SpeechRecognition instance
  useEffect(() => {
    if (!SpeechConstructor) {
      setState('unsupported');
      setError({
        code: 'unsupported_browser',
        message: 'Web Speech API is not supported in this browser. Use Chrome, Edge, or Safari.',
        raw: 'window.SpeechRecognition and window.webkitSpeechRecognition are undefined',
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }

    try {
      const recognition = new SpeechConstructor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';

      recognition.onstart = () => {
        setState('listening');
        setLastEvent('onstart: speech recognition started');
        setLastEventTime(new Date().toLocaleTimeString());
        setError(null);
      };

      recognition.onspeechstart = () => {
        setLastEvent('onspeechstart: voice sound detected');
        setLastEventTime(new Date().toLocaleTimeString());
      };

      recognition.onspeechend = () => {
        setLastEvent('onspeechend: voice sound ended');
        setLastEventTime(new Date().toLocaleTimeString());
      };

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result[0].transcript;
          if (result.isFinal) {
            const cleaned = transcript.trim();
            if (cleaned) {
              setLastFinalizedText(cleaned);
              setLastEvent(`onresult: final "${cleaned}"`);
              setLastEventTime(new Date().toLocaleTimeString());
              if (onFinalRef.current) {
                onFinalRef.current(cleaned, language);
              }
            }
          } else {
            interim += transcript;
          }
        }
        setCurrentInterim(interim);
      };

      // 9. Display actual browser error messages
      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        console.warn('SpeechRecognition error event:', event);
        const errorCode = event.error || 'unknown_error';
        let friendlyMessage = `Browser Speech Recognition error: ${errorCode}`;

        if (errorCode === 'not-allowed') {
          friendlyMessage =
            'Microphone or speech permission was denied. Click Start Listening directly to request permission.';
        } else if (errorCode === 'no-speech') {
          friendlyMessage = 'No speech detected before timeout. Speak into your microphone.';
        } else if (errorCode === 'audio-capture') {
          friendlyMessage = 'Audio capture failed. Ensure a working microphone is selected.';
        } else if (errorCode === 'network') {
          friendlyMessage =
            'Network error: Speech service could not communicate with Google speech servers.';
        } else if (errorCode === 'service-not-allowed') {
          friendlyMessage = 'Speech recognition service is blocked by browser policy.';
        }

        setError({
          code: errorCode,
          message: friendlyMessage,
          raw: event.message || errorCode,
          timestamp: new Date().toLocaleTimeString(),
        });
        setLastEvent(`onerror: ${errorCode}`);
        setLastEventTime(new Date().toLocaleTimeString());
        setState('error');
      };

      recognition.onend = () => {
        // If user still wants to listen and no error occurred, restart
        if (isUserIntendingListen.current) {
          try {
            recognition.start();
          } catch (e) {
            setState('stopped');
          }
        } else {
          setState('stopped');
        }
        setLastEvent('onend: speech recognition ended');
        setLastEventTime(new Date().toLocaleTimeString());
        setCurrentInterim('');
      };

      recognitionRef.current = recognition;
    } catch (err: any) {
      console.error('Failed to construct SpeechRecognition:', err);
      setState('error');
      setError({
        code: err.name || 'ConstructorError',
        message: err.message || 'Failed to construct SpeechRecognition instance.',
        raw: err.toString(),
        timestamp: new Date().toLocaleTimeString(),
      });
    }

    return () => {
      isUserIntendingListen.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch (e) {}
        recognitionRef.current = null;
      }
    };
  }, [language, SpeechConstructor]);

  // 8. Explicit Start Listening triggered by DIRECT USER CLICK
  const startListening = useCallback(() => {
    if (!isSupported || !recognitionRef.current) {
      setError({
        code: 'unsupported',
        message: 'Web Speech API is not supported in this browser.',
        raw: 'SpeechConstructor is null',
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }

    setError(null);
    setState('starting');
    isUserIntendingListen.current = true;
    setLastEvent('startListening() called by user click');
    setLastEventTime(new Date().toLocaleTimeString());

    try {
      recognitionRef.current.start();
    } catch (err: any) {
      // If already started or browser throws:
      console.warn('SpeechRecognition.start() error:', err);
      if (err.name !== 'InvalidStateError') {
        setError({
          code: err.name || 'StartError',
          message: `Browser rejected speech start: ${err.message || err.name}`,
          raw: err.toString(),
          timestamp: new Date().toLocaleTimeString(),
        });
        setState('error');
      }
    }
  }, [isSupported]);

  // Stop Listening triggered by user click
  const stopListening = useCallback(() => {
    isUserIntendingListen.current = false;
    setState('stopped');
    setCurrentInterim('');
    setLastEvent('stopListening() called by user click');
    setLastEventTime(new Date().toLocaleTimeString());

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {
        console.warn('SpeechRecognition.stop() error:', e);
      }
    }
  }, []);

  const toggleListening = useCallback(() => {
    if (state === 'listening' || state === 'starting') {
      stopListening();
    } else {
      startListening();
    }
  }, [state, startListening, stopListening]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isSupported,
    constructorType,
    state,
    isListening: state === 'listening',
    currentInterim,
    lastFinalizedText,
    error,
    lastEvent,
    lastEventTime,
    startListening,
    stopListening,
    toggleListening,
    clearError,
  };
}
