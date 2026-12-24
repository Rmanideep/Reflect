"""Local audio validation, FFmpeg preprocessing, VAD, and acoustic feature extraction.

Design principles:
- Uses Silero VAD when torch + silero_vad are installed; otherwise falls back to a
  real, deterministic RMS energy VAD implemented with numpy (never faked).
- Uses Praat/Parselmouth and/or Librosa when installed; otherwise uses numpy
  autocorrelation F0 pitch estimation and frame RMS intensity stats.
- Never invents metrics: unavailable values are returned as None.
- Never infers confidence, personality, or leadership from arbitrary pitch/loudness thresholds.
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from typing import Any

import numpy as np
import soundfile as sf

from app.lecturette.schemas import FillerWordHit, SpeechMetrics, SpeechSegment

SUPPORTED_AUDIO_EXTENSIONS: set[str] = {
    ".webm",
    ".wav",
    ".mp3",
    ".m4a",
    ".mp4",
    ".ogg",
    ".opus",
    ".flac",
    ".aac",
}

SUPPORTED_MIME_PREFIXES: tuple[str, ...] = (
    "audio/",
    "video/webm",
    "video/mp4",
    "application/ogg",
    "application/octet-stream",
)

# Deterministic filler words/phrases commonly seen in Indian English SSB lecturettes.
FILLER_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("um", re.compile(r"\b(?:um+|umm+)\b", re.IGNORECASE)),
    ("uh", re.compile(r"\b(?:uh+|uhh+|er+|err+)\b", re.IGNORECASE)),
    ("like", re.compile(r"\blike\b", re.IGNORECASE)),
    ("you know", re.compile(r"\byou know\b", re.IGNORECASE)),
    ("actually", re.compile(r"\bactually\b", re.IGNORECASE)),
    ("basically", re.compile(r"\bbasically\b", re.IGNORECASE)),
    ("literally", re.compile(r"\bliterally\b", re.IGNORECASE)),
    ("so", re.compile(r"\bso\b(?:\s*,\s*|\s+)(?:uh|um|like|basically)?", re.IGNORECASE)),
    ("kind of", re.compile(r"\bkind of\b", re.IGNORECASE)),
    ("sort of", re.compile(r"\bsort of\b", re.IGNORECASE)),
    ("i mean", re.compile(r"\bi mean\b", re.IGNORECASE)),
)


class AudioProcessingError(ValueError):
    """Raised when uploaded audio is invalid, unsupported, corrupted, or out of limits."""


@dataclass(frozen=True)
class PreprocessedAudio:
    wav_path: Path
    original_bytes_hash: str
    duration_seconds: float
    sample_rate: int
    channels: int
    audio_format: str


def compute_audio_hash(audio_bytes: bytes) -> str:
    """Return SHA-256 hex digest of raw audio bytes for caching and deduplication."""
    return hashlib.sha256(audio_bytes).hexdigest()


def validate_audio_upload(
    audio_bytes: bytes,
    content_type: str | None,
    filename: str | None = None,
    *,
    max_bytes: int = 15 * 1024 * 1024,
) -> str:
    """Validate audio payload size, MIME type, and return normalized format."""
    if not audio_bytes:
        raise AudioProcessingError("Uploaded audio recording is empty.")
    if len(audio_bytes) > max_bytes:
        mb = max_bytes / (1024 * 1024)
        raise AudioProcessingError(f"Audio recording exceeds the {mb:.0f} MB limit.")

    mime = (content_type or "").split(";", 1)[0].strip().lower()
    ext = Path(filename or "").suffix.lower()
    if mime and not mime.startswith(SUPPORTED_MIME_PREFIXES):
        raise AudioProcessingError(f"Unsupported audio content type: '{mime}'.")
    if ext and ext not in SUPPORTED_AUDIO_EXTENSIONS:
        raise AudioProcessingError(f"Unsupported audio file extension: '{ext}'.")

    mime_to_fmt = {
        "audio/webm": "webm",
        "video/webm": "webm",
        "audio/wav": "wav",
        "audio/x-wav": "wav",
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/mp4": "mp4",
        "video/mp4": "mp4",
        "audio/m4a": "m4a",
        "audio/x-m4a": "m4a",
        "audio/ogg": "ogg",
        "application/ogg": "ogg",
        "audio/opus": "ogg",
        "audio/flac": "flac",
        "audio/aac": "aac",
    }
    return mime_to_fmt.get(mime) or (ext.lstrip(".") if ext else "webm")


def convert_to_standard_wav(
    audio_bytes: bytes,
    audio_format: str,
    *,
    sample_rate: int = 16000,
    max_duration_seconds: float = 240.0,
    min_duration_seconds: float = 0.5,
    output_dir: Path | None = None,
) -> PreprocessedAudio:
    """Use FFmpeg to convert uploaded audio to standardized 16kHz mono PCM WAV."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise AudioProcessingError(
            "FFmpeg is not installed on the server. Audio preprocessing requires FFmpeg."
        )

    work_dir = output_dir or Path(tempfile.gettempdir())
    work_dir.mkdir(parents=True, exist_ok=True)
    digest = compute_audio_hash(audio_bytes)
    suffix = f".{audio_format}" if audio_format else ".webm"

    with tempfile.NamedTemporaryFile(dir=work_dir, suffix=suffix, delete=False) as src:
        src_path = Path(src.name)
        src.write(audio_bytes)

    wav_path = work_dir / f"reflect_lec_{digest[:16]}.wav"
    cmd = [
        ffmpeg,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-c:a",
        "pcm_s16le",
        str(wav_path),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=45, check=False)
        if proc.returncode != 0 or not wav_path.exists() or wav_path.stat().st_size < 100:
            detail = (proc.stderr or "").strip()[:240]
            raise AudioProcessingError(
                f"Audio file could not be decoded or is corrupted. {detail}".strip()
            )
    except subprocess.TimeoutExpired as exc:
        raise AudioProcessingError("Audio conversion timed out.") from exc
    finally:
        src_path.unlink(missing_ok=True)

    try:
        info = sf.info(str(wav_path))
        duration = float(info.duration)
    except Exception as exc:
        wav_path.unlink(missing_ok=True)
        raise AudioProcessingError(f"Decoded WAV file is invalid: {exc}") from exc

    if duration < min_duration_seconds:
        wav_path.unlink(missing_ok=True)
        raise AudioProcessingError(
            f"Recording is too short ({duration:.2f}s). Please record at least {min_duration_seconds:.1f}s."
        )
    if duration > max_duration_seconds:
        wav_path.unlink(missing_ok=True)
        raise AudioProcessingError(
            f"Recording exceeds the maximum allowed duration ({max_duration_seconds:.0f}s)."
        )

    return PreprocessedAudio(
        wav_path=wav_path,
        original_bytes_hash=digest,
        duration_seconds=round(duration, 3),
        sample_rate=int(info.samplerate),
        channels=int(info.channels),
        audio_format="wav",
    )


def _detect_speech_segments_silero(
    samples: np.ndarray, sample_rate: int
) -> tuple[list[tuple[float, float]], str] | None:
    """Use Silero VAD if torch + silero_vad are installed."""
    try:
        import torch  # type: ignore
        from silero_vad import get_speech_timestamps, load_silero_vad  # type: ignore
    except ImportError:
        return None

    try:
        model = load_silero_vad()
        wav_tensor = torch.from_numpy(samples.astype(np.float32))
        timestamps = get_speech_timestamps(wav_tensor, model, sampling_rate=sample_rate)
        segs = [
            (round(t["start"] / sample_rate, 3), round(t["end"] / sample_rate, 3))
            for t in timestamps
            if t["end"] > t["start"]
        ]
        return segs, "silero-vad"
    except Exception:
        return None


def _detect_speech_segments_energy(
    samples: np.ndarray, sample_rate: int, frame_ms: int = 30
) -> tuple[list[tuple[float, float]], str]:
    """Deterministic RMS-energy VAD fallback using numpy when Silero VAD is unavailable."""
    frame_len = max(1, int(sample_rate * frame_ms / 1000))
    if len(samples) < frame_len:
        return [], "numpy-rms-vad"

    trimmed = samples[: (len(samples) // frame_len) * frame_len]
    frames = trimmed.reshape(-1, frame_len)
    rms = np.sqrt(np.mean(frames.astype(np.float64) ** 2, axis=1) + 1e-12)

    noise_floor = float(np.percentile(rms, 15))
    peak_level = float(np.percentile(rms, 95))
    # Absolute minimum avoids classifying pure digital silence as speech.
    if peak_level < 0.005:
        return [], "numpy-rms-vad"

    threshold = max(0.008, noise_floor * 2.5, peak_level * 0.12)
    is_speech = rms >= threshold

    # Bridge tiny dips (<210ms) and discard tiny blips (<120ms).
    raw_segments: list[tuple[int, int]] = []
    start: int | None = None
    for idx, active in enumerate(is_speech):
        if active and start is None:
            start = idx
        elif not active and start is not None:
            raw_segments.append((start, idx))
            start = None
    if start is not None:
        raw_segments.append((start, len(is_speech)))

    merged: list[tuple[int, int]] = []
    min_gap_frames = max(1, int(210 / frame_ms))
    for s, e in raw_segments:
        if merged and s - merged[-1][1] <= min_gap_frames:
            merged[-1] = (merged[-1][0], e)
        else:
            merged.append((s, e))

    min_len_frames = max(1, int(120 / frame_ms))
    sec_per_frame = frame_len / sample_rate
    final_segs = [
        (round(s * sec_per_frame, 3), round(e * sec_per_frame, 3))
        for s, e in merged
        if (e - s) >= min_len_frames
    ]
    return final_segs, "numpy-rms-vad"


def _build_timeline_and_pause_stats(
    speech_spans: list[tuple[float, float]], total_duration: float
) -> tuple[list[SpeechSegment], float, float, int, int, float | None, float | None, float | None]:
    timeline: list[SpeechSegment] = []
    cursor = 0.0
    speaking_total = 0.0
    pauses: list[float] = []

    for start, end in speech_spans:
        start = max(cursor, min(total_duration, start))
        end = max(start, min(total_duration, end))
        if start - cursor >= 0.25:
            pauses.append(start - cursor)
            timeline.append(
                SpeechSegment(start_seconds=round(cursor, 3), end_seconds=round(start, 3), kind="silence")
            )
        elif start - cursor > 0.02:
            timeline.append(
                SpeechSegment(start_seconds=round(cursor, 3), end_seconds=round(start, 3), kind="silence")
            )
        if end > start:
            speaking_total += end - start
            timeline.append(
                SpeechSegment(start_seconds=round(start, 3), end_seconds=round(end, 3), kind="speech")
            )
        cursor = end

    if total_duration - cursor > 0.02:
        if total_duration - cursor >= 0.25 and speech_spans:
            pauses.append(total_duration - cursor)
        timeline.append(
            SpeechSegment(
                start_seconds=round(cursor, 3),
                end_seconds=round(total_duration, 3),
                kind="silence",
            )
        )

    silence_total = max(0.0, total_duration - speaking_total)
    pause_count = len(pauses)
    long_pause_count = sum(1 for p in pauses if p >= 2.0)
    avg_pause = round(sum(pauses) / pause_count, 3) if pause_count > 0 else None
    longest_pause = round(max(pauses), 3) if pause_count > 0 else None
    ratio = round(speaking_total / silence_total, 3) if silence_total > 0.05 else None
    return (
        timeline,
        round(speaking_total, 3),
        round(silence_total, 3),
        pause_count,
        long_pause_count,
        avg_pause,
        longest_pause,
        ratio,
    )


def _extract_pitch_and_intensity(
    wav_path: Path, samples: np.ndarray, sample_rate: int
) -> tuple[float | None, float | None, float | None, float | None, str]:
    """Extract F0 pitch mean/std and intensity variation using Parselmouth/Librosa/numpy."""
    # 1. Try Praat / Parselmouth (gold-standard F0 + intensity)
    try:
        import parselmouth  # type: ignore

        snd = parselmouth.Sound(str(wav_path))
        pitch = snd.to_pitch(pitch_floor=65, pitch_ceiling=400)
        f0 = pitch.selected_array["frequency"]
        voiced = f0[f0 > 0]
        intensity = snd.to_intensity(minimum_pitch=75)
        db_vals = intensity.values[0]
        db_valid = db_vals[np.isfinite(db_vals) & (db_vals > 20)]
        pitch_mean = round(float(np.mean(voiced)), 2) if voiced.size >= 5 else None
        pitch_std = round(float(np.std(voiced)), 2) if voiced.size >= 5 else None
        intensity_std = round(float(np.std(db_valid)), 2) if db_valid.size >= 5 else None
        vol_consistency = (
            round(float(max(0.0, min(1.0, 1.0 - (np.std(db_valid) / 25.0)))), 3)
            if db_valid.size >= 5
            else None
        )
        return pitch_mean, pitch_std, intensity_std, vol_consistency, "praat-parselmouth"
    except ImportError:
        pass
    except Exception:
        pass

    # 2. Try Librosa
    try:
        import librosa  # type: ignore

        f0, _, _ = librosa.pyin(
            samples.astype(np.float32), fmin=65, fmax=400, sr=sample_rate
        )
        voiced = f0[np.isfinite(f0)] if f0 is not None else np.array([])
        rms = librosa.feature.rms(y=samples.astype(np.float32))[0]
        db_vals = 20.0 * np.log10(np.maximum(rms, 1e-6))
        db_valid = db_vals[db_vals > -60.0]
        pitch_mean = round(float(np.mean(voiced)), 2) if voiced.size >= 5 else None
        pitch_std = round(float(np.std(voiced)), 2) if voiced.size >= 5 else None
        intensity_std = round(float(np.std(db_valid)), 2) if db_valid.size >= 5 else None
        vol_consistency = (
            round(float(max(0.0, min(1.0, 1.0 - (np.std(db_valid) / 25.0)))), 3)
            if db_valid.size >= 5
            else None
        )
        return pitch_mean, pitch_std, intensity_std, vol_consistency, "librosa-pyin"
    except ImportError:
        pass
    except Exception:
        pass

    # 3. Deterministic numpy autocorrelation F0 + frame RMS dB
    frame_len = max(256, int(sample_rate * 0.04))
    hop_len = max(128, int(sample_rate * 0.02))
    min_lag = max(1, int(sample_rate / 400))
    max_lag = min(frame_len - 1, int(sample_rate / 65))

    db_list: list[float] = []
    f0_list: list[float] = []
    if len(samples) >= frame_len:
        for i in range(0, len(samples) - frame_len + 1, hop_len):
            frame = samples[i : i + frame_len].astype(np.float64)
            rms = float(np.sqrt(np.mean(frame**2) + 1e-12))
            db = 20.0 * np.log10(max(rms, 1e-6))
            if db > -50.0:
                db_list.append(db)
                centered = frame - np.mean(frame)
                energy = float(np.dot(centered, centered))
                if energy > 1e-6 and max_lag > min_lag:
                    corr = np.correlate(centered, centered, mode="full")[frame_len - 1 :]
                    search = corr[min_lag:max_lag]
                    if search.size > 0:
                        best_rel = int(np.argmax(search))
                        peak_ratio = float(search[best_rel]) / energy
                        if peak_ratio >= 0.45:
                            lag = min_lag + best_rel
                            f0_list.append(sample_rate / lag)

    pitch_mean = round(float(np.mean(f0_list)), 2) if len(f0_list) >= 5 else None
    pitch_std = round(float(np.std(f0_list)), 2) if len(f0_list) >= 5 else None
    intensity_std = round(float(np.std(db_list)), 2) if len(db_list) >= 5 else None
    vol_consistency = (
        round(float(max(0.0, min(1.0, 1.0 - (np.std(db_list) / 25.0)))), 3)
        if len(db_list) >= 5
        else None
    )
    return pitch_mean, pitch_std, intensity_std, vol_consistency, "numpy-autocorr"


def _describe_modulation(pitch_std_hz: float | None, intensity_std_db: float | None) -> str | None:
    """Neutral acoustic descriptor (never infers confidence or personality)."""
    if pitch_std_hz is None and intensity_std_db is None:
        return None
    if pitch_std_hz is not None:
        if pitch_std_hz < 12:
            return "Narrow pitch variation (relatively flat acoustic contour)"
        if pitch_std_hz < 28:
            return "Moderate pitch variation"
        return "Wide pitch variation (noticeable tonal shifts)"
    if intensity_std_db is not None:
        if intensity_std_db < 3.5:
            return "Narrow volume variation"
        if intensity_std_db < 7.0:
            return "Moderate volume variation"
        return "Wide volume variation"
    return None


def count_filler_words(transcript: str) -> tuple[int, list[str], list[FillerWordHit]]:
    """Deterministically count common filler words in the raw transcript."""
    cleaned = (transcript or "").strip()
    if not cleaned:
        return 0, [], []
    hits: list[FillerWordHit] = []
    found_words: list[str] = []
    total = 0
    for label, pattern in FILLER_PATTERNS:
        matches = pattern.findall(cleaned)
        # Be conservative with "so" to avoid over-counting normal conjunctions.
        if label == "so":
            explicit = re.findall(r"\bso\b(?:\s*,\s*|\s+(?:uh|um|like|basically)\b)", cleaned, re.IGNORECASE)
            count = len(explicit)
        else:
            count = len(matches)
        if count > 0:
            total += count
            hits.append(FillerWordHit(word=label, count=count))
            found_words.append(label)
    return total, found_words, hits


def extract_acoustic_metrics(
    wav_path: Path,
    *,
    duration_seconds: float | None = None,
    transcript: str | None = None,
) -> SpeechMetrics:
    """Run VAD + F0 pitch + intensity acoustic analysis on a standardized mono WAV file."""
    samples, sample_rate = sf.read(str(wav_path), dtype="float32")
    if samples.ndim > 1:
        samples = np.mean(samples, axis=1)
    total_duration = (
        float(duration_seconds)
        if duration_seconds is not None
        else (len(samples) / float(sample_rate) if sample_rate > 0 else 0.0)
    )

    silero = _detect_speech_segments_silero(samples, int(sample_rate))
    if silero is not None:
        speech_spans, vad_engine = silero
    else:
        speech_spans, vad_engine = _detect_speech_segments_energy(samples, int(sample_rate))

    (
        timeline,
        speaking_sec,
        silence_sec,
        pause_count,
        long_pause_count,
        avg_pause,
        longest_pause,
        ratio,
    ) = _build_timeline_and_pause_stats(speech_spans, total_duration)

    pitch_mean, pitch_std, intensity_std, vol_consistency, acoustic_engine = (
        _extract_pitch_and_intensity(wav_path, samples, int(sample_rate))
    )

    words_per_min: float | None = None
    overall_rate_wpm: float | None = None
    articulation_rate_wpm: float | None = None
    filler_count: int | None = None
    filler_words: list[str] = []
    filler_breakdown: list[FillerWordHit] = []

    if transcript is not None:
        word_count = len(transcript.split())
        if word_count > 0 and total_duration > 0:
            overall_rate_wpm = round(word_count / (total_duration / 60.0), 1)
            words_per_min = overall_rate_wpm
        if word_count > 0 and speaking_sec > 0.5:
            articulation_rate_wpm = round(word_count / (speaking_sec / 60.0), 1)
        filler_count, filler_words, filler_breakdown = count_filler_words(transcript)

    return SpeechMetrics(
        words_per_minute=words_per_min,
        overall_speaking_rate_wpm=overall_rate_wpm,
        articulation_rate_wpm=articulation_rate_wpm,
        total_duration_seconds=round(total_duration, 3),
        speaking_duration_seconds=speaking_sec,
        silence_duration_seconds=silence_sec,
        pause_count=pause_count,
        long_pause_count=long_pause_count,
        average_pause_seconds=avg_pause,
        longest_pause_seconds=longest_pause,
        filler_word_count=filler_count,
        filler_words=filler_words,
        filler_word_breakdown=filler_breakdown,
        pitch_mean_hz=pitch_mean,
        pitch_variation_hz=pitch_std,
        intensity_variation_db=intensity_std,
        volume_consistency_score=vol_consistency,
        speech_to_silence_ratio=ratio,
        voice_modulation_indicator=_describe_modulation(pitch_std, intensity_std),
        vad_engine=vad_engine,
        acoustic_engine=acoustic_engine,
        segments=timeline[:120],
    )


def enrich_metrics_with_transcript(metrics: SpeechMetrics, transcript: str) -> SpeechMetrics:
    """Attach WPM, articulation rate, and deterministic filler stats after STT finishes."""
    word_count = len((transcript or "").split())
    total_dur = metrics.total_duration_seconds or 0.0
    speaking_dur = metrics.speaking_duration_seconds or 0.0
    overall_wpm = round(word_count / (total_dur / 60.0), 1) if word_count > 0 and total_dur > 0 else None
    articulation_wpm = (
        round(word_count / (speaking_dur / 60.0), 1) if word_count > 0 and speaking_dur > 0.5 else None
    )
    filler_count, filler_words, filler_breakdown = count_filler_words(transcript)
    return metrics.model_copy(
        update={
            "words_per_minute": overall_wpm,
            "overall_speaking_rate_wpm": overall_wpm,
            "articulation_rate_wpm": articulation_wpm,
            "filler_word_count": filler_count,
            "filler_words": filler_words,
            "filler_word_breakdown": filler_breakdown,
        }
    )


def cleanup_temp_file(path: Path | None) -> None:
    if path is not None:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


def persist_audio_file(audio_bytes: bytes, audio_format: str, audio_hash: str, storage_dir: Path) -> Path:
    """Persist validated audio recording server-side for authenticated playback/retention."""
    storage_dir.mkdir(parents=True, exist_ok=True)
    safe_fmt = re.sub(r"[^a-z0-9]", "", (audio_format or "webm").lower()) or "webm"
    out_path = storage_dir / f"{audio_hash[:32]}.{safe_fmt}"
    if not out_path.exists():
        tmp = out_path.with_suffix(f".{safe_fmt}.tmp")
        tmp.write_bytes(audio_bytes)
        os.replace(tmp, out_path)
    return out_path
