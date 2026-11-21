import React from 'react';
import {
  Video,
  Mic,
  Activity,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  RefreshCw,
  X,
  Volume2,
  Radio,
  Sparkles,
} from 'lucide-react';
import { UseUserMediaResult } from '../hooks/useUserMedia';
import { UseSpeechToTextResult } from '../hooks/useSpeechToText';

interface MediaDiagnosticsPanelProps {
  media: UseUserMediaResult;
  speech: UseSpeechToTextResult;
  isOpen: boolean;
  onClose: () => void;
  webrtcState?: string;
  signalingConnected?: boolean;
}

export const MediaDiagnosticsPanel: React.FC<MediaDiagnosticsPanelProps> = ({
  media,
  speech,
  isOpen,
  onClose,
  webrtcState,
  signalingConnected,
}) => {
  if (!isOpen) return null;

  const renderBadge = (type: 'success' | 'warning' | 'error' | 'neutral', text: string) => {
    const styles = {
      success: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
      warning: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
      error: 'bg-red-500/20 text-red-300 border-red-500/30',
      neutral: 'bg-white/10 text-white/70 border-white/15',
    };
    return (
      <span className={`px-2 py-0.5 rounded text-[11px] font-mono border ${styles[type]}`}>
        {text}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in text-white">
      <div className="bg-[#181226] rounded-3xl max-w-2xl w-full p-6 sm:p-8 border border-white/15 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-6">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-[#C4B5FD]" />
            <div>
              <h2 className="text-lg font-bold font-display text-white">
                Media & Device Diagnostics
              </h2>
              <p className="text-xs text-white/60">
                Live inspection of browser media APIs, permissions, and speech recognition.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close diagnostics"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-6 text-xs">
          
          {/* Section 1: Camera Diagnostics */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#C4B5FD]" />
                <h3 className="font-bold text-sm text-white">Camera Subsystem</h3>
              </div>
              <div className="flex items-center gap-2">
                {media.cameraStatus === 'ready' && renderBadge('success', 'Live & Ready')}
                {media.cameraStatus === 'requesting' && renderBadge('warning', 'Requesting...')}
                {media.cameraStatus === 'disabled' && renderBadge('neutral', 'Camera Off')}
                {media.cameraStatus === 'denied' && renderBadge('error', 'Permission Denied')}
                {media.cameraStatus === 'error' && renderBadge('error', 'Error')}
                {media.cameraStatus === 'uninitialized' && renderBadge('neutral', 'Uninitialized')}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">getUserMedia API</span>
                <span className="font-mono font-medium text-white/90">
                  {media.hasGetUserMedia ? 'Available' : 'Unavailable'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Permission State</span>
                <span className="font-mono font-medium text-white/90 uppercase">
                  {media.cameraPermission}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">HTML &lt;video&gt; Element</span>
                <span className="font-mono font-medium text-white/90">
                  {media.videoDiagnostics.hasSrcObject ? 'srcObject Attached' : 'Not Attached'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">video.play() Status</span>
                <span className="font-mono font-medium text-white/90 uppercase">
                  {media.videoDiagnostics.playState}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5 col-span-2">
                <span className="text-[10px] text-white/50 block">Feed Resolution</span>
                <span className="font-mono font-medium text-white/90">
                  {media.videoDiagnostics.videoWidth > 0
                    ? `${media.videoDiagnostics.videoWidth} × ${media.videoDiagnostics.videoHeight} px (ReadyState: ${media.videoDiagnostics.readyState})`
                    : 'Awaiting video metadata'}
                </span>
              </div>
            </div>

            {/* Camera Error Display */}
            {media.cameraError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200">
                <span className="font-bold block text-[11px] mb-0.5">
                  Actual Browser Error ({media.cameraError.name}):
                </span>
                <p className="font-mono text-[11px]">{media.cameraError.message}</p>
                <span className="text-[10px] text-red-300/70 mt-1 block">
                  Logged at {media.cameraError.timestamp}
                </span>
              </div>
            )}

            {media.videoDiagnostics.playError && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">
                <span className="font-bold block text-[11px] mb-0.5">Video Play Error:</span>
                <p className="font-mono text-[11px]">{media.videoDiagnostics.playError}</p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={media.requestCamera}
                className="px-3 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white font-medium transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Request Camera Permission</span>
              </button>
            </div>
          </div>

          {/* Section 2: Microphone Diagnostics */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#C4B5FD]" />
                <h3 className="font-bold text-sm text-white">Microphone Subsystem</h3>
              </div>
              <div className="flex items-center gap-2">
                {media.micStatus === 'ready' && renderBadge('success', 'Live & Ready')}
                {media.micStatus === 'requesting' && renderBadge('warning', 'Requesting...')}
                {media.micStatus === 'muted' && renderBadge('neutral', 'Muted')}
                {media.micStatus === 'denied' && renderBadge('error', 'Permission Denied')}
                {media.micStatus === 'error' && renderBadge('error', 'Error')}
                {media.micStatus === 'uninitialized' && renderBadge('neutral', 'Uninitialized')}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Permission State</span>
                <span className="font-mono font-medium text-white/90 uppercase">
                  {media.micPermission}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Sound Activity</span>
                <span className="font-mono font-medium text-white/90">
                  {media.hasAudioActivity ? 'Voice Detected' : 'Silent / Below Threshold'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Frequency Level</span>
                <span className="font-mono font-medium text-white/90">
                  {media.audioLevel} / 255
                </span>
              </div>
            </div>

            {/* Microphone Error Display */}
            {media.micError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200">
                <span className="font-bold block text-[11px] mb-0.5">
                  Actual Browser Error ({media.micError.name}):
                </span>
                <p className="font-mono text-[11px]">{media.micError.message}</p>
                <span className="text-[10px] text-red-300/70 mt-1 block">
                  Logged at {media.micError.timestamp}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={media.requestMicrophone}
                className="px-3 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white font-medium transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Request Microphone Permission</span>
              </button>
            </div>
          </div>

          {/* Section 3: Speech Recognition Diagnostics */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#C4B5FD]" />
                <h3 className="font-bold text-sm text-white">Web Speech API Subsystem</h3>
              </div>
              <div className="flex items-center gap-2">
                {speech.state === 'listening' && renderBadge('success', 'Listening')}
                {speech.state === 'starting' && renderBadge('warning', 'Starting...')}
                {speech.state === 'idle' && renderBadge('neutral', 'Idle')}
                {speech.state === 'stopped' && renderBadge('neutral', 'Stopped')}
                {speech.state === 'error' && renderBadge('error', 'Error')}
                {speech.state === 'unsupported' && renderBadge('error', 'Unsupported')}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Engine Constructor</span>
                <span className="font-mono font-medium text-white/90">
                  {speech.constructorType === 'standard' && 'window.SpeechRecognition'}
                  {speech.constructorType === 'webkit' && 'webkitSpeechRecognition'}
                  {speech.constructorType === 'none' && 'Not Supported'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Last Speech Event</span>
                <span className="font-mono font-medium text-white/90 truncate block" title={speech.lastEvent}>
                  {speech.lastEvent}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Last Event Time</span>
                <span className="font-mono font-medium text-white/90">
                  {speech.lastEventTime || 'None'}
                </span>
              </div>
            </div>

            {/* Speech Error Display */}
            {speech.error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200">
                <span className="font-bold block text-[11px] mb-0.5">
                  Speech Recognition Error ({speech.error.code}):
                </span>
                <p className="font-mono text-[11px]">{speech.error.message}</p>
                <span className="text-[10px] text-red-300/70 mt-1 block">
                  Logged at {speech.error.timestamp}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={speech.toggleListening}
                disabled={!speech.isSupported}
                className="px-3 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white font-medium transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <span>{speech.isListening ? 'Stop Listening' : 'Start Speech Recognition (Direct Click)'}</span>
              </button>
            </div>
          </div>

          {/* Section 4: WebRTC & Signaling Diagnostics */}
          <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#C4B5FD]" />
                <h3 className="font-bold text-sm text-white">WebRTC & Signaling Gateway</h3>
              </div>
              <div className="flex items-center gap-2">
                {signalingConnected ? renderBadge('success', 'Signaling Connected') : renderBadge('warning', 'Signaling Pending')}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">Peer Connection Pipeline</span>
                <span className="font-mono font-medium text-emerald-400">
                  {webrtcState || 'Local Ready · Awaiting Remote Peer'}
                </span>
              </div>

              <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-[10px] text-white/50 block">STUN ICE Servers</span>
                <span className="font-mono font-medium text-white/90">
                  stun:stun.l.google.com:19302
                </span>
              </div>
            </div>
          </div>

        </div>

        {/* Footer Actions */}
        <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={media.retryAll}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry All Permissions</span>
          </button>

          <button
            onClick={onClose}
            className="px-5 py-2 bg-[#7C3AED] hover:bg-[#6D28D9] rounded-xl text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Close Diagnostics
          </button>
        </div>

      </div>
    </div>
  );
};
