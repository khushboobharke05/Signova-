import { FilesetResolver, HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision';

export interface RecognizedISLSign {
  id: string;
  name: string;
  hindiName: string;
  gloss: string;
  confidence: number;
  description: string;
  twoHanded: boolean;
}

export interface HandTrackingState {
  handCount: number;
  handsPresent: boolean;
  recognizedSign: RecognizedISLSign | null;
  statusMessage: string;
}

// MediaPipe HandLandmarker Singleton
let landmarkerInstance: HandLandmarker | null = null;
let isLoadingLandmarker = false;
let landmarkerLoadPromise: Promise<HandLandmarker | null> | null = null;

export async function getHandLandmarker(): Promise<HandLandmarker | null> {
  if (landmarkerInstance) {
    return landmarkerInstance;
  }
  if (isLoadingLandmarker && landmarkerLoadPromise) {
    return landmarkerLoadPromise;
  }

  isLoadingLandmarker = true;
  landmarkerLoadPromise = (async () => {
    try {
      // Load WASM binaries from official CDN
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
      );

      // Create HandLandmarker with float16 model supporting 2 hands for ISL
      const landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });

      landmarkerInstance = landmarker;
      isLoadingLandmarker = false;
      return landmarker;
    } catch (gpuError) {
      console.warn('GPU HandLandmarker initialization failed, falling back to CPU delegate:', gpuError);
      try {
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
        landmarkerInstance = landmarker;
        isLoadingLandmarker = false;
        return landmarker;
      } catch (cpuError) {
        console.error('Failed to load HandLandmarker on CPU as well:', cpuError);
        isLoadingLandmarker = false;
        return null;
      }
    }
  })();

  return landmarkerLoadPromise;
}

// Draw 21 hand landmarks and skeleton connections on canvas
export function drawHandLandmarks(
  ctx: CanvasRenderingContext2D,
  landmarksList: Array<Array<{ x: number; y: number; z?: number }>>,
  canvasWidth: number,
  canvasHeight: number
) {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  // Connections between the 21 landmarks of a hand
  const CONNECTIONS = [
    // Palm
    [0, 1], [1, 2], [2, 3], [3, 4], // Thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // Index
    [5, 9], [9, 10], [10, 11], [11, 12], // Middle
    [9, 13], [13, 14], [14, 15], [15, 16], // Ring
    [13, 17], [17, 18], [18, 19], [19, 20], // Pinky
    [0, 17], // Base palm closure
  ];

  landmarksList.forEach((landmarks, handIndex) => {
    const isLeftHand = handIndex === 0;
    const strokeColor = isLeftHand ? 'rgba(196, 181, 253, 0.85)' : 'rgba(233, 213, 255, 0.85)';
    const jointColor = isLeftHand ? '#7C3AED' : '#9333EA';

    // Draw connection lines
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = strokeColor;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    CONNECTIONS.forEach(([startIdx, endIdx]) => {
      const p1 = landmarks[startIdx];
      const p2 = landmarks[endIdx];
      if (p1 && p2) {
        ctx.beginPath();
        ctx.moveTo(p1.x * canvasWidth, p1.y * canvasHeight);
        ctx.lineTo(p2.x * canvasWidth, p2.y * canvasHeight);
        ctx.stroke();
      }
    });

    // Draw 21 joint landmark dots
    landmarks.forEach((p, idx) => {
      const x = p.x * canvasWidth;
      const y = p.y * canvasHeight;
      const isTip = [4, 8, 12, 16, 20].includes(idx);
      const radius = isTip ? 4.5 : 3;

      // Glow effect for fingertips
      if (isTip) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 3, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(124, 58, 237, 0.35)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
      ctx.fillStyle = isTip ? '#FFFFFF' : jointColor;
      ctx.fill();
      ctx.strokeStyle = '#6D28D9';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  });
}

// Geometric Analysis & Landmark Feature Extraction for ISL Classification
export function analyzeISLGesture(
  landmarksList: Array<Array<{ x: number; y: number; z?: number }>>
): RecognizedISLSign | null {
  if (!landmarksList || landmarksList.length === 0) return null;

  // Case 1: Two-Handed ISL Sign - Namaste / Greetings
  if (landmarksList.length >= 2) {
    const handA = landmarksList[0];
    const handB = landmarksList[1];

    // Wrist coordinates
    const wristA = handA[0];
    const wristB = handB[0];
    // Middle fingertip coordinates
    const tipA = handA[12];
    const tipB = handB[12];
    // Middle MCP (base of finger)
    const mcpA = handA[9];
    const mcpB = handB[9];

    // Distance between wrist and fingertips of opposing hands
    const wristDist = Math.hypot(wristA.x - wristB.x, wristA.y - wristB.y);
    const tipDist = Math.hypot(tipA.x - tipB.x, tipA.y - tipB.y);
    const mcpDist = Math.hypot(mcpA.x - mcpB.x, mcpA.y - mcpB.y);

    // Verticality: fingertips should be above wrists
    const fingersUpwardA = tipA.y < wristA.y - 0.08;
    const fingersUpwardB = tipB.y < wristB.y - 0.08;

    // Palms pressed together: small distance between wrists and fingertips in central frame
    if (tipDist < 0.16 && mcpDist < 0.18 && wristDist < 0.22 && fingersUpwardA && fingersUpwardB) {
      return {
        id: 'isl-namaste',
        name: 'Namaste / Greetings',
        hindiName: 'नमस्ते / प्रणाम',
        gloss: '[ISL: NAMASTE]',
        confidence: 0.94,
        description: 'Two-handed joined palms at chest level',
        twoHanded: true,
      };
    }
  }

  // Case 2: Single-Handed Signs
  const hand = landmarksList[0];
  const wrist = hand[0];
  const thumbTip = hand[4];
  const thumbIp = hand[3];
  const indexTip = hand[8];
  const indexPip = hand[6];
  const indexMcp = hand[5];
  const middleTip = hand[12];
  const middlePip = hand[10];
  const ringTip = hand[16];
  const ringPip = hand[14];
  const pinkyTip = hand[20];
  const pinkyPip = hand[18];

  // Helper: check if finger is extended (tip is further from wrist than PIP joint)
  const isIndexExtended = Math.hypot(indexTip.x - wrist.x, indexTip.y - wrist.y) >
                          Math.hypot(indexPip.x - wrist.x, indexPip.y - wrist.y) * 1.15;
  const isMiddleExtended = Math.hypot(middleTip.x - wrist.x, middleTip.y - wrist.y) >
                           Math.hypot(middlePip.x - wrist.x, middlePip.y - wrist.y) * 1.15;
  const isRingExtended = Math.hypot(ringTip.x - wrist.x, ringTip.y - wrist.y) >
                         Math.hypot(ringPip.x - wrist.x, ringPip.y - wrist.y) * 1.15;
  const isPinkyExtended = Math.hypot(pinkyTip.x - wrist.x, pinkyTip.y - wrist.y) >
                          Math.hypot(pinkyPip.x - wrist.x, pinkyPip.y - wrist.y) * 1.15;
  const isThumbUpward = thumbTip.y < thumbIp.y && thumbTip.y < indexMcp.y;

  // 1. Open Hand / Hello (Five extended fingers)
  if (isIndexExtended && isMiddleExtended && isRingExtended && isPinkyExtended) {
    return {
      id: 'isl-hello',
      name: 'Open Hand / Hello',
      hindiName: 'हैलो / नमस्ते',
      gloss: '[ISL: HELLO / ATTENTION]',
      confidence: 0.91,
      description: 'Open flat hand with extended fingers',
      twoHanded: false,
    };
  }

  // 2. Thumbs Up / Agreed / Good (Thumb up, other 4 fingers curled)
  if (isThumbUpward && !isIndexExtended && !isMiddleExtended && !isRingExtended && !isPinkyExtended) {
    return {
      id: 'isl-thumbs-up',
      name: 'Agreed / Good',
      hindiName: 'सहमत / अच्छा',
      gloss: '[ISL: AGREED / GOOD]',
      confidence: 0.93,
      description: 'Thumb extended upward with fingers curled',
      twoHanded: false,
    };
  }

  // 3. Victory / Two / Peace (Index and Middle extended, Ring and Pinky curled)
  if (isIndexExtended && isMiddleExtended && !isRingExtended && !isPinkyExtended) {
    return {
      id: 'isl-two',
      name: 'Number Two / Peace',
      hindiName: 'दो / शांति',
      gloss: '[ISL: NUMBER TWO]',
      confidence: 0.9,
      description: 'Index and middle fingers extended in V shape',
      twoHanded: false,
    };
  }

  // 4. Pointing / You / One (Only Index extended)
  if (isIndexExtended && !isMiddleExtended && !isRingExtended && !isPinkyExtended) {
    return {
      id: 'isl-you',
      name: 'You / Pointing',
      hindiName: 'आप / तुम',
      gloss: '[ISL: YOU / THIS]',
      confidence: 0.88,
      description: 'Index finger extended forward',
      twoHanded: false,
    };
  }

  // If hands are present but don't match any validated small-vocabulary sign:
  return null;
}
