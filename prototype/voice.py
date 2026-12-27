"""Local prototype bridge to Edge's online neural voice service.

This is a real network TTS call, not a commercial SLA or a Doubao voice.
Only the supplied spoken text is sent. Credentials are not used by this bridge.
Dependencies are installed locally into .pydeps, never into a global interpreter.
"""
from __future__ import annotations

import argparse
from array import array
import asyncio
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from time import perf_counter
import wave

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / '.pydeps'))
VOICES = ('zh-CN-XiaoyiNeural', 'zh-CN-XiaoxiaoNeural')
PROFILES = ('clean', 'ajing-soft-v1', 'ajing-talk-v2', 'ajing-natural-v3')


def audio_filters(profile: str) -> str:
    if profile == 'ajing-talk-v2':
        # Keep consonants and a little body; no pitch/formant/time stretching.
        return ('highpass=f=70,equalizer=f=210:t=q:w=0.8:g=0.7,'
                'equalizer=f=3400:t=q:w=1.1:g=-0.8,'
                'acompressor=threshold=0.16:ratio=1.6:attack=18:release=140:makeup=1.08,'
                'loudnorm=I=-18:TP=-1.5:LRA=9')
    if profile == 'ajing-soft-v1':
        return ('highpass=f=85,equalizer=f=320:t=q:w=0.7:g=-1.2,'
                'equalizer=f=2900:t=q:w=0.8:g=-1.8,lowpass=f=10000,'
                'acompressor=threshold=0.125:ratio=2:attack=12:release=110:makeup=1.25,'
                'loudnorm=I=-18:TP=-1.5:LRA=7')
    if profile in ('clean', 'ajing-natural-v3'):
        return 'anull'
    raise ValueError('unsupported voice profile')


def measure_loudness(source: Path) -> dict:
    measured = subprocess.run([shutil.which('ffmpeg'), '-hide_banner', '-nostats', '-i', str(source),
                               '-af', 'loudnorm=I=-18:TP=-2:LRA=11:print_format=json', '-f', 'null', '-'],
                              capture_output=True, text=True, timeout=8,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    match = re.search(r'\{\s*"input_i"[\s\S]*?\}', measured.stderr)
    if measured.returncode or not match:
        raise RuntimeError('voice loudness measurement failed')
    values = json.loads(match.group(0))
    integrated, true_peak = float(values['input_i']), float(values['input_tp'])
    if not all(math.isfinite(v) for v in (integrated, true_peak)):
        raise RuntimeError('voice has no measurable signal')
    return {'lufs': integrated, 'truePeakDb': true_peak}


def soften_audio(source: Path, profile: str, destination: Path | None = None) -> dict:
    """Gentle tonal balance/compression only. No pitch or playback-rate change."""
    if profile not in PROFILES:
        raise ValueError('unsupported voice profile')
    if profile == 'clean':
        return {'profile': profile, 'pitchShift': 0}
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('ffmpeg is required for the soft voice profile')
    fd, filename = tempfile.mkstemp(prefix='.soft-', suffix='.mp3', dir=source.parent)
    os.close(fd)
    output = Path(filename)
    # Remove rumble and slight upper-mid hardness; preserve consonants. A 2:1
    # compressor rounds loud peaks; normalize the speaking voice to -18 LUFS
    # with -1.5 dBTP ceiling so comparisons are not decided by loudness alone.
    filters = audio_filters(profile)
    try:
        measurement = None
        if profile == 'ajing-natural-v3':
            # Measure first, then apply one constant gain. Preserve phrase-level
            # dynamics instead of compressing every expressive accent alike.
            levels = measure_loudness(source)
            integrated, true_peak = levels['lufs'], levels['truePeakDb']
            gain = min(-18-integrated, -2-true_peak, 12)
            filters = f'volume={gain:.6f}dB'
            measurement = {'inputLufs': integrated, 'inputTruePeakDb': true_peak,
                           'gainDb': round(gain, 6), 'normalization': 'constant-gain',
                           'compression': False, 'pitchShift': 0, 'timeStretch': False,
                           'targetLimitedByPeak': gain < -18-integrated-.01}
        result = subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                                 '-i', str(source), '-af', filters, '-codec:a', 'libmp3lame',
                                 '-ar', '24000', '-b:a', '96k', str(output)], capture_output=True, timeout=8,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        if result.returncode or output.stat().st_size < 128:
            raise RuntimeError('voice post-processing failed')
        if measurement:
            measured_output = measure_loudness(output)
            if measured_output['truePeakDb'] > -1.5:
                raise RuntimeError('encoded voice exceeded true-peak headroom')
            measurement['output'] = measured_output
        output.replace(destination or source)
        return {'profile': profile, 'pitchShift': 0, 'processor': 'ffmpeg',
                'revision': 4 if profile == 'ajing-natural-v3' else 3 if profile == 'ajing-talk-v2' else 2,
                'loudnessTargetLufs': -18, 'truePeakTargetDb': -2 if measurement else -1.5,
                **({'measurement': measurement} if measurement else {})}
    finally:
        output.unlink(missing_ok=True)


def parse_rate(value: str) -> int:
    if not re.fullmatch(r'[+-]?\d{1,2}%?', value):
        raise ValueError('rate must be an integer percentage from -20 to 20')
    rate = int(value.rstrip('%'))
    if not -20 <= rate <= 20:
        raise ValueError('rate must be from -20 to 20')
    return rate


def parse_pitch(value: str) -> int:
    if not re.fullmatch(r'[+-]?\d{1,2}(?:Hz)?', value):
        raise ValueError('pitch must be an integer Hz value from -12 to 12')
    pitch = int(value.removesuffix('Hz'))
    if not -12 <= pitch <= 12:
        raise ValueError('pitch must be from -12 to 12 Hz')
    return pitch


def output_path(value: str, suffix: str) -> Path:
    path = Path(value).resolve()
    audio_root = (ROOT / 'audio').resolve()
    if not path.is_relative_to(audio_root) or path.suffix.lower() != suffix:
        raise ValueError(f'output must be a {suffix} file inside the project audio directory')
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


async def _synthesize_once(text: str, voice: str, rate: int, output: Path, metadata: Path, pitch: int = 0) -> dict:
    import edge_tts
    started = perf_counter()
    first_audio = first_boundary = None

    if voice not in VOICES:
        raise ValueError('unsupported voice')
    if type(rate) is not int or not -20 <= rate <= 20:
        raise ValueError('rate must be an integer from -20 to 20')
    if type(pitch) is not int or not -12 <= pitch <= 12:
        raise ValueError('pitch must be an integer from -12 to 12 Hz')
    if not text.strip() or len(text) > 250:
        raise ValueError('text must contain 1–250 characters')
    # Plain text only; edge-tts escapes SSML. No arbitrary remote URL or voice ID.
    if any(ord(ch) < 32 and ch not in '\n\t' for ch in text):
        raise ValueError('text contains control characters')
    proxy = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    communicate = edge_tts.Communicate(
        text, voice, rate=f'{rate:+d}%', pitch=f'{pitch:+d}Hz', boundary='WordBoundary',
        proxy=proxy, connect_timeout=8, receive_timeout=16,
    )
    words = []
    total_bytes = 0
    fd, temp_name = tempfile.mkstemp(prefix='.tts-', suffix='.mp3.part', dir=output.parent)
    temp = Path(temp_name)
    try:
        with os.fdopen(fd, 'wb') as audio:
            async for chunk in communicate.stream():
                if chunk['type'] == 'audio':
                    if first_audio is None and chunk['data']:
                        first_audio = perf_counter() - started
                    audio.write(chunk['data'])
                    total_bytes += len(chunk['data'])
                elif chunk['type'] == 'WordBoundary':
                    if first_boundary is None:
                        first_boundary = perf_counter() - started
                    start = chunk['offset'] / 10_000_000
                    duration = chunk['duration'] / 10_000_000
                    words.append({'text': chunk['text'], 'start': start,
                                  'duration': duration, 'end': start + duration})
        if total_bytes < 128:
            raise RuntimeError('voice service returned no usable audio')
        result = {'path': str(output), 'words': words, 'provider': 'edge-neural',
                  'voice': voice, 'rate': rate, 'pitch': pitch, 'bytes': total_bytes,
                  'timing': {'firstAudioByteSeconds': first_audio,
                             'firstWordBoundarySeconds': first_boundary,
                             'networkCompleteSeconds': perf_counter() - started,
                             'playbackMode': 'complete-file'}}
        # Do not report word end as full file duration. The browser decodes that.
        if words:
            result['speechEnd'] = words[-1]['end']
        temp.replace(output)
        metadata.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
        return result
    finally:
        temp.unlink(missing_ok=True)


async def synthesize(text: str, voice: str, rate: int, output: Path, metadata: Path, pitch: int = 0, profile: str = 'clean') -> dict:
    """Retry a transient connection failure once, within the 24s CLI budget.

    Each attempt owns a temporary file, so an interrupted stream cannot become a
    playable cache entry. Permission, rate-limit, validation and content errors
    are deliberately not retried.
    """
    import aiohttp
    started = perf_counter()
    for attempt in range(2):
        try:
            attempt_started = perf_counter()
            result = await asyncio.wait_for(
                _synthesize_once(text, voice, rate, output, metadata, pitch), timeout=11,
            )
            if profile != 'clean':
                try:
                    result['processing'] = await asyncio.to_thread(soften_audio, output, profile)
                    result['bytes'] = output.stat().st_size
                    metadata.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
                except Exception:
                    # An unprocessed file must never masquerade as the requested profile.
                    output.unlink(missing_ok=True)
                    metadata.unlink(missing_ok=True)
                    raise
            timing = result.setdefault('timing', {})
            # First bytes are measured inside the provider stream; the browser
            # still waits for the completed file. Include retries in latency.
            for key in ('firstAudioByteSeconds', 'firstWordBoundarySeconds', 'networkCompleteSeconds'):
                if isinstance(timing.get(key), (int, float)):
                    timing[key] += attempt_started - started
            timing.update(attempts=attempt+1, synthesisReadySeconds=perf_counter()-started,
                          playbackMode='complete-file')
            metadata.write_text(json.dumps(result, ensure_ascii=False), encoding='utf-8')
            return result
        except (aiohttp.ClientConnectionError, asyncio.TimeoutError):
            if attempt:
                raise
        except aiohttp.ClientResponseError as exc:
            if attempt or not 500 <= exc.status <= 599:
                raise
        await asyncio.sleep(0.5)
    raise RuntimeError('voice retry budget exhausted')


def validate_delivery(text: str, delivery: dict) -> list[dict]:
    """Only accept a bounded, lossless pacing plan, never executable SSML."""
    if not isinstance(delivery, dict) or delivery.get('version') != 1:
        raise ValueError('unsupported delivery version')
    segments = delivery.get('segments')
    if not isinstance(segments, list) or not 1 <= len(segments) <= 4:
        raise ValueError('delivery must contain 1–4 segments')
    for item in segments:
        if not isinstance(item, dict) or not isinstance(item.get('text'), str) or not item['text'].strip():
            raise ValueError('invalid delivery text')
        if type(item.get('rate')) is not int or not -20 <= item['rate'] <= 20:
            raise ValueError('invalid delivery rate')
        if type(item.get('pauseAfterMs')) is not int or not 0 <= item['pauseAfterMs'] <= 500:
            raise ValueError('invalid delivery pause')
    if ''.join(item['text'] for item in segments) != text or segments[-1]['pauseAfterMs'] != 0:
        raise ValueError('delivery must preserve the complete spoken text')
    return segments


def decode_piece(source: Path, words: list[dict]) -> dict:
    """Trim only outside both detected signal AND provider word bounds."""
    ffmpeg = shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('ffmpeg is required for directed speech')
    run = subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-i', str(source),
                          '-f', 's16le', '-ac', '1', '-ar', '24000', 'pipe:1'],
                         capture_output=True, timeout=8, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if run.returncode or len(run.stdout) < 480:
        raise RuntimeError('voice decoding failed')
    pcm = array('h', run.stdout)
    if sys.byteorder != 'little':
        pcm.byteswap()
    block = 240  # 10 ms, conservative -50 dBFS threshold; preserve soft onsets.
    active = [start for start in range(0, len(pcm), block)
              if math.sqrt(sum(x*x for x in pcm[start:start+block]) / len(pcm[start:start+block])) > 104]
    if not active:
        raise RuntimeError('voice service returned silent audio')
    signal_start, signal_end = active[0], min(len(pcm), active[-1] + block)
    start = max(0, signal_start - 720)
    end = min(len(pcm), signal_end + 1440)
    if words:
        start = min(start, max(0, int(min(w['start'] for w in words)*24000) - 720))
        end = max(end, min(len(pcm), int(max(w['end'] for w in words)*24000) + 1440))
    trimmed = pcm[start:end]
    return {'pcm': trimmed, 'trimStart': start/24000, 'duration': len(trimmed)/24000,
            'leadingSilence': max(0, signal_start-start)/24000,
            'trailingSilence': max(0, end-signal_end)/24000}


def assemble_delivery(pieces: list[dict], segments: list[dict]) -> tuple[array, list, list]:
    pcm, words, timeline = array('h'), [], []
    for index, (piece, segment) in enumerate(zip(pieces, segments)):
        offset = len(pcm)/24000
        pcm.extend(piece['pcm'])
        for word in piece['words']:
            # Encoder decoding removed the leading MP3 padding before this trim.
            start = max(0, word['start']-piece['trimStart'])+offset
            end = min(piece['duration'], word['end']-piece['trimStart'])+offset
            if end > start:
                words.append({**word, 'start': start, 'end': end, 'duration': end-start})
        gap = 0
        if index+1 < len(pieces):
            gap = max(0, segment['pauseAfterMs']/1000-piece['trailingSilence']-pieces[index+1]['leadingSilence'])
            pcm.extend(array('h', [0])*round(gap*24000))
        timeline.append({'text': segment['text'], 'rate': segment['rate'], 'start': offset,
                         'end': offset+piece['duration'], 'pauseAfterMs': segment['pauseAfterMs'],
                         'insertedSilenceMs': round(gap*1000, 3)})
    return pcm, words, timeline


async def synthesize_directed(text: str, voice: str, output: Path, metadata: Path,
                              delivery: dict, profile: str = 'ajing-talk-v2') -> dict:
    started = perf_counter()
    segments = validate_delivery(text, delivery)
    filters = audio_filters(profile)
    if voice not in VOICES or not text.strip() or len(text) > 250:
        raise ValueError('invalid directed voice or text')
    semaphore = asyncio.Semaphore(2)
    with tempfile.TemporaryDirectory(prefix='.delivery-', dir=output.parent) as directory:
        async def piece(index, segment):
            async with semaphore:
                dispatched = perf_counter() - started
                source = Path(directory)/f'{index}.mp3'
                data = await synthesize(segment['text'], voice, segment['rate'], source, source.with_suffix('.json'), 0, 'clean')
                decoded = await asyncio.to_thread(decode_piece, source, data['words'])
                return {**decoded, 'words': data['words'],
                        'timing': {**data.get('timing', {}), 'dispatchSeconds': dispatched}}
        # All-or-nothing: no published audio/cache if any segment fails.
        tasks = [asyncio.create_task(piece(i, segment)) for i, segment in enumerate(segments)]
        try:
            pieces = await asyncio.gather(*tasks)
        except BaseException:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            raise
        pcm, words, timeline = assemble_delivery(pieces, segments)
        encoded = Path(directory)/'complete.mp3'
        if sys.byteorder != 'little':
            pcm.byteswap()
        natural_processing = None
        if profile == 'ajing-natural-v3':
            raw = Path(directory)/'assembled.wav'
            with wave.open(str(raw), 'wb') as file:
                file.setnchannels(1)
                file.setsampwidth(2)
                file.setframerate(24000)
                file.writeframes(pcm.tobytes())
            natural_processing = soften_audio(raw, profile, encoded)
        else:
            result = subprocess.run([shutil.which('ffmpeg'), '-hide_banner', '-loglevel', 'error', '-y',
                                     '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', '-af', filters,
                                     '-codec:a', 'libmp3lame', '-ar', '24000', '-b:a', '96k', str(encoded)],
                                    input=pcm.tobytes(), capture_output=True, timeout=8,
                                    creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            if result.returncode or encoded.stat().st_size < 128:
                raise RuntimeError('directed voice encoding failed')
        data = {'provider': 'edge-neural', 'voice': voice, 'pitch': 0, 'words': words,
                'speechEnd': words[-1]['end'] if words else None, 'duration': len(pcm)/24000,
                'bytes': encoded.stat().st_size, 'provisional': True, 'voiceApproved': False,
                'timing': {'playbackMode': 'complete-file',
                           'synthesisReadySeconds': perf_counter()-started,
                           'firstAudioByteSeconds': (
                               pieces[0]['timing']['dispatchSeconds'] + pieces[0]['timing']['firstAudioByteSeconds']
                               if pieces[0]['timing'].get('firstAudioByteSeconds') is not None else None),
                           'segments': [p['timing'] for p in pieces]},
                'delivery': {'version': 1, 'style': delivery.get('style'), 'segments': timeline},
                'processing': natural_processing or {'profile': profile, 'revision': 3, 'pitchShift': 0,
                               'processor': 'ffmpeg', 'loudnessTargetLufs': -18, 'truePeakTargetDb': -1.5}}
        encoded.replace(output)
        try:
            metadata.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        except BaseException:
            output.unlink(missing_ok=True)
            raise
        return data


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    parser = argparse.ArgumentParser()
    parser.add_argument('--text', required=True)
    parser.add_argument('--voice', default='zh-CN-XiaoyiNeural')
    parser.add_argument('--rate', default='-8%')
    parser.add_argument('--pitch', default='+0Hz')
    parser.add_argument('--profile', choices=PROFILES, default='clean')
    parser.add_argument('--delivery-json', help='Trusted bounded pacing plan; original pitch only')
    parser.add_argument('--output', required=True)
    parser.add_argument('--metadata')
    args = parser.parse_args()
    try:
        output = output_path(args.output, '.mp3')
        metadata = output_path(args.metadata or str(output.with_suffix('.json')), '.json')
        if args.delivery_json:
            if len(args.delivery_json) > 8000 or parse_pitch(args.pitch) != 0:
                raise ValueError('directed speech requires bounded plan and original pitch')
            work = synthesize_directed(args.text, args.voice, output, metadata, json.loads(args.delivery_json), args.profile)
        else:
            work = synthesize(args.text, args.voice, parse_rate(args.rate), output, metadata, parse_pitch(args.pitch), args.profile)
        result = asyncio.run(asyncio.wait_for(work, timeout=29))
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as exc:
        # Error type is actionable and cannot leak service URLs or proxy credentials.
        error = str(exc) if isinstance(exc, (ValueError, ModuleNotFoundError)) else type(exc).__name__
        print(json.dumps({'error': error, 'provider': 'edge-neural'}, ensure_ascii=False))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
