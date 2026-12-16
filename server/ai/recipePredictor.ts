import { GoogleGenAI } from '@google/genai';
import type {
  EmpiricalCalibrationSummary,
  GroundingSource,
  MilkThickness,
  PredictionMode,
  RecipePredictionResult,
} from '../../src/types/machine.ts';
import { getMachineCounters, getSettings, listRecipes, listSessions, logAiPrediction } from '../db.ts';

const THICKNESS_MULTIPLIER: Record<MilkThickness, number> = {
  Thin: 1.08,
  Medium: 1.0,
  Thick: 0.88,
};

export class PredictorServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'PREDICTION_ERROR') {
    super(message);
    this.name = 'PredictorServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getDensity(thickness: MilkThickness): number {
  const s = getSettings();
  if (thickness === 'Thin') return s.densityThin;
  if (thickness === 'Thick') return s.densityThick;
  return s.densityMedium;
}

function buildEmpiricalContext(dishName: string, milkThickness: MilkThickness): EmpiricalCalibrationSummary {
  const sessions = listSessions(200);
  const completed = sessions.filter((s) => s.status === 'Completed' && s.targetVolumeMl > 0);
  const normalized = dishName.trim().toLowerCase();
  const keyword = normalized.split(/\s+/).find((w) => w.length >= 3) ?? normalized;

  const matchedDishSessions = completed.filter((s) => {
    const rec = s.recipeName.toLowerCase();
    return rec.includes(normalized) || (keyword.length >= 3 && rec.includes(keyword));
  });

  const thicknessSessions = completed.filter((s) => s.milkThickness === milkThickness);
  const samplePool = matchedDishSessions.length > 0 ? matchedDishSessions : thicknessSessions;

  if (samplePool.length === 0) {
    return {
      matchedSessionsCount: 0,
      thicknessSessionsCount: 0,
      avgYieldAccuracyPct: null,
      avgDurationSec: null,
      avgRpm: null,
      latestSessionRecipe: null,
    };
  }

  const avgYieldAccuracyPct = Number(
    (
      samplePool.reduce((acc, s) => acc + (s.actualVolumeMl / Math.max(1, s.targetVolumeMl)) * 100, 0) /
      samplePool.length
    ).toFixed(1)
  );
  const avgDurationSec = Math.round(
    samplePool.reduce((acc, s) => acc + s.durationSec, 0) / samplePool.length
  );
  const avgRpm = Math.round(samplePool.reduce((acc, s) => acc + s.targetRpm, 0) / samplePool.length);

  return {
    matchedSessionsCount: matchedDishSessions.length,
    thicknessSessionsCount: thicknessSessions.length,
    avgYieldAccuracyPct,
    avgDurationSec,
    avgRpm,
    latestSessionRecipe: samplePool[0]?.recipeName ?? null,
  };
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const slice = candidate.slice(firstBrace, lastBrace + 1);
      return JSON.parse(slice) as Record<string, unknown>;
    }
    throw new Error('Model response did not contain a parseable JSON object.');
  }
}

function clampToStep5(value: unknown, fallback: number, min = 20, max = 2500): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return fallback;
  return Math.max(min, Math.min(max, Math.round(num / 5) * 5));
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

/**
 * Local calibrated regression model grounded with historical SQLite machine sessions.
 */
function predictWithLocalCalibratedModel(
  dishName: string,
  servings: number,
  milkThickness: MilkThickness,
  empiricalCalibration: EmpiricalCalibrationSummary
): RecipePredictionResult {
  const presets = listRecipes();
  const normalized = dishName.trim().toLowerCase();
  const matched = presets.find(
    (p) =>
      p.dishName.toLowerCase() === normalized ||
      p.dishName.toLowerCase().includes(normalized) ||
      normalized.includes(p.dishName.toLowerCase().split(' ')[0])
  );

  let predictedVolumeMl: number;
  let culinaryNote: string;

  if (matched) {
    const ratio = servings / matched.baseServings;
    const dampenedScale = ratio <= 1 ? Math.pow(ratio, 0.92) : 1 + (ratio - 1) * 0.9;
    const thicknessFactor = THICKNESS_MULTIPLIER[milkThickness] / THICKNESS_MULTIPLIER[matched.defaultThickness];
    const raw = matched.baseVolumeMl * dampenedScale * thicknessFactor;
    predictedVolumeMl = Math.max(30, Math.round(raw / 5) * 5);
    culinaryNote = `Calibrated against ${matched.category} (${matched.prepStyle} style) baseline of ${matched.baseVolumeMl} mL per ${matched.baseServings} servings.`;
  } else {
    const raw = servings * 45 * THICKNESS_MULTIPLIER[milkThickness];
    predictedVolumeMl = Math.max(40, Math.round(raw / 5) * 5);
    culinaryNote = `Estimated using standard coconut milk portioning curve (~45 mL/serving adjusted for ${milkThickness.toLowerCase()} richness).`;
  }

  const settings = getSettings();
  const densityUsed = getDensity(milkThickness);
  const estimatedWeightG = Number((predictedVolumeMl * densityUsed + settings.servoTransitOffsetG).toFixed(1));
  const recommendedWaterMl =
    milkThickness === 'Thick'
      ? Math.round(predictedVolumeMl * 0.65)
      : milkThickness === 'Thin'
      ? Math.round(predictedVolumeMl * 1.35)
      : Math.round(predictedVolumeMl * 1.0);
  const defaultDuration = milkThickness === 'Thick' ? 105 : milkThickness === 'Thin' ? 75 : 90;
  const defaultRpm = milkThickness === 'Thick' ? 1350 : milkThickness === 'Thin' ? 1100 : 1200;

  const recommendedDurationSec =
    empiricalCalibration.avgDurationSec !== null
      ? Math.round((defaultDuration + empiricalCalibration.avgDurationSec) / 2)
      : defaultDuration;
  const recommendedRpm =
    empiricalCalibration.avgRpm !== null
      ? clampInt(
          Math.round((defaultRpm + empiricalCalibration.avgRpm) / 2),
          defaultRpm,
          settings.minRpmLimit,
          settings.maxRpmLimit
        )
      : clampInt(defaultRpm, defaultRpm, settings.minRpmLimit, settings.maxRpmLimit);

  const realWorldInsight =
    empiricalCalibration.avgYieldAccuracyPct !== null
      ? `Calibrated locally with ${
          empiricalCalibration.matchedSessionsCount > 0
            ? `${empiricalCalibration.matchedSessionsCount} matching`
            : `${empiricalCalibration.thicknessSessionsCount} ${milkThickness.toLowerCase()}-milk`
        } completed machine runs (avg yield accuracy ${empiricalCalibration.avgYieldAccuracyPct}%).`
      : 'Computed from offline calibrated Sri Lankan culinary regression curves and unit HX711 density constants.';

  return {
    dishName: matched ? matched.dishName : dishName.trim(),
    servings,
    milkThickness,
    predictedVolumeMl,
    estimatedWeightG,
    densityUsed,
    recommendedWaterMl,
    recommendedDurationSec,
    recommendedRpm,
    culinaryNote,
    realWorldInsight,
    empiricalCalibration,
    predictionMode: 'local',
    modelSource: 'Calibrated Local Regression + Machine Data',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function mapGeminiError(err: unknown): PredictorServiceError {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('permission_denied') || lower.includes('403')) {
    return new PredictorServiceError(
      'Gemini API authentication failed. Please check your GEMINI_API_KEY in Settings > Secrets.',
      403,
      'GEMINI_AUTH_ERROR'
    );
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return new PredictorServiceError(
      'Gemini API rate limit or quota reached. Wait a moment and retry, or switch to the Offline Calibrated Model.',
      429,
      'GEMINI_RATE_LIMIT'
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new PredictorServiceError(
      'Configured Gemini model is currently unavailable for real-world search grounding.',
      404,
      'GEMINI_MODEL_NOT_FOUND'
    );
  }
  return new PredictorServiceError(
    `Real-world AI prediction failed: ${message}`,
    502,
    'GEMINI_UPSTREAM_ERROR'
  );
}

export async function predictRecipeCoconutMilk(
  dishName: string,
  servings: number,
  milkThickness: MilkThickness,
  mode: PredictionMode = 'real_world'
): Promise<RecipePredictionResult> {
  const cleanDish = dishName.trim();
  const safeServings = Math.max(1, Math.min(30, Math.round(servings)));
  const empiricalCalibration = buildEmpiricalContext(cleanDish, milkThickness);
  const baseline = predictWithLocalCalibratedModel(cleanDish, safeServings, milkThickness, empiricalCalibration);

  if (mode === 'local') {
    logAiPrediction({
      dishName: baseline.dishName,
      servings: safeServings,
      milkThickness,
      predictedMl: baseline.predictedVolumeMl,
      modelSource: baseline.modelSource,
    });
    return baseline;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new PredictorServiceError(
      'GEMINI_API_KEY is not configured in Settings > Secrets. Add your API key for real-world web grounding, or switch to the Offline Calibrated Model.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  const settings = getSettings();
  const counters = getMachineCounters();
  const densityUsed = getDensity(milkThickness);

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const machineContextSummary = [
    `Unit: ${settings.machineName} (${counters.totalCycles} completed lifetime cycles)`,
    `Calibrated density for ${milkThickness} coconut milk: ${densityUsed.toFixed(3)} g/mL`,
    `HX711 servo transit offset: ${settings.servoTransitOffsetG} g`,
    `Safe motor RPM bounds: ${settings.minRpmLimit}–${settings.maxRpmLimit} RPM`,
    empiricalCalibration.avgYieldAccuracyPct !== null
      ? `Historical machine runs (${
          empiricalCalibration.matchedSessionsCount > 0
            ? `${empiricalCalibration.matchedSessionsCount} matching dish runs`
            : `${empiricalCalibration.thicknessSessionsCount} ${milkThickness} runs`
        }): avg yield accuracy ${empiricalCalibration.avgYieldAccuracyPct}%, avg duration ${empiricalCalibration.avgDurationSec}s, avg speed ${empiricalCalibration.avgRpm} RPM`
      : 'No prior completed runs for this specific dish yet',
    `Local regression reference estimate: ${baseline.predictedVolumeMl} mL`,
  ].join('\n- ');

  const prompt =
    `Use Google Search to check real-world culinary recipes and authentic coconut milk quantities for "${cleanDish}" scaled to ${safeServings} servings with "${milkThickness}" coconut milk consistency.\n\n` +
    `Convert standard real-world recipe measures (such as cups where 1 cup = 240 mL, or 400 mL cans) accurately for ${safeServings} people, adjusting for ${milkThickness} milk richness (Thin = light/second-press gravy, Medium = balanced everyday milk, Thick = rich first-press cream).\n\n` +
    `Also incorporate this live COCOFLOW extraction hardware context:\n- ${machineContextSummary}\n\n` +
    `Respond ONLY with a valid JSON object (no surrounding prose or markdown) with this exact structure:\n` +
    `{\n` +
    `  "predictedVolumeMl": <integer rounded to nearest 5, between 20 and 2500>,\n` +
    `  "recommendedWaterMl": <integer rounded to nearest 5, water needed for extraction>,\n` +
    `  "recommendedDurationSec": <integer between 30 and 240>,\n` +
    `  "recommendedRpm": <integer between ${settings.minRpmLimit} and ${settings.maxRpmLimit}>,\n` +
    `  "culinaryNote": "<1-2 concise sentences explaining how this coconut milk volume and thickness fits the dish>",\n` +
    `  "realWorldInsight": "<1-2 concise sentences citing real-world recipe ratios/conventions found via search and how they align with machine calibration>"\n` +
    `}`;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction:
            'You are a precision culinary & IoT extraction portioning engine for COCOFLOW. Always search real-world recipes when estimating quantities, ground your answer in authentic cooking data and the provided hardware telemetry, and reply strictly with valid JSON.',
        },
      });

      const parsed = extractJsonObject(response.text ?? '{}');
      const finalVol = clampToStep5(parsed.predictedVolumeMl, baseline.predictedVolumeMl, 20, 2500);
      const recommendedWaterMl = clampToStep5(
        parsed.recommendedWaterMl,
        milkThickness === 'Thick'
          ? Math.round(finalVol * 0.65)
          : milkThickness === 'Thin'
          ? Math.round(finalVol * 1.35)
          : Math.round(finalVol * 1.0),
        10,
        3500
      );
      const recommendedDurationSec = clampInt(
        parsed.recommendedDurationSec,
        baseline.recommendedDurationSec,
        30,
        240
      );
      const recommendedRpm = clampInt(
        parsed.recommendedRpm,
        baseline.recommendedRpm,
        settings.minRpmLimit,
        settings.maxRpmLimit
      );

      const estimatedWeightG = Number((finalVol * densityUsed + settings.servoTransitOffsetG).toFixed(1));

      const candidate = response.candidates?.[0];
      const groundingMeta = candidate?.groundingMetadata;
      const rawChunks = groundingMeta?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const groundingSources: GroundingSource[] = [];
      for (const chunk of rawChunks) {
        const uri = chunk.web?.uri?.trim();
        const title = chunk.web?.title?.trim() || uri;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          groundingSources.push({ title: title || 'Web Reference', uri });
        }
      }
      const searchQueries = (groundingMeta?.webSearchQueries ?? []).filter(
        (q): q is string => Boolean(q && q.trim())
      );

      const culinaryNote =
        typeof parsed.culinaryNote === 'string' && parsed.culinaryNote.trim()
          ? parsed.culinaryNote.trim()
          : baseline.culinaryNote;
      const realWorldInsight =
        typeof parsed.realWorldInsight === 'string' && parsed.realWorldInsight.trim()
          ? parsed.realWorldInsight.trim()
          : baseline.realWorldInsight;

      const result: RecipePredictionResult = {
        dishName: cleanDish,
        servings: safeServings,
        milkThickness,
        predictedVolumeMl: finalVol,
        estimatedWeightG,
        densityUsed,
        recommendedWaterMl,
        recommendedDurationSec,
        recommendedRpm,
        culinaryNote,
        realWorldInsight,
        groundingSources,
        searchQueries,
        empiricalCalibration,
        predictionMode: 'real_world',
        modelSource: 'Gemini AI (Real-World Search + Machine Data)',
      };

      logAiPrediction({
        dishName: result.dishName,
        servings: safeServings,
        milkThickness,
        predictedMl: result.predictedVolumeMl,
        modelSource: result.modelSource,
      });
      return result;
    } catch (err) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      if (attempt === 0 && (mapped.statusCode === 429 || mapped.statusCode === 502)) {
        await sleep(800);
        continue;
      }
      throw mapped;
    }
  }

  throw mapGeminiError(lastErr);
}
