import argparse
import base64
import math
import os
import struct
import subprocess
import sys
import wave


DEFAULT_MODEL = os.environ.get("OMNIVOICE_MODEL", "k2-fsa/OmniVoice")
VALID_ENGLISH_INSTRUCTS = {
    "american accent",
    "australian accent",
    "british accent",
    "canadian accent",
    "child",
    "chinese accent",
    "elderly",
    "female",
    "high pitch",
    "indian accent",
    "japanese accent",
    "korean accent",
    "low pitch",
    "male",
    "middle-aged",
    "moderate pitch",
    "portuguese accent",
    "russian accent",
    "teenager",
    "very high pitch",
    "very low pitch",
    "whisper",
    "young adult",
}


def _best_device():
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda"
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def _voice_to_instruction(voice):
    voice = (voice or "").strip()
    lower = voice.lower()
    if lower in {"vi_female_premium", "vi_female", "vietnamese_female"}:
        return "female, young adult, moderate pitch"
    if lower in {"vi_male_premium", "vi_male", "vietnamese_male"}:
        return "male, young adult, moderate pitch"
    if lower in {"vi_young_female", "vietnamese_young_female"}:
        return "female, teenager, high pitch"
    if lower in {"vi_soft_female", "vietnamese_soft_female"}:
        return "female, young adult, low pitch"
    return _sanitize_instruction(voice) or "female, young adult, moderate pitch"


def _sanitize_instruction(instruct):
    if not instruct:
        return ""

    items = [item.strip().lower() for item in instruct.split(",")]
    valid_items = []
    for item in items:
        if item in VALID_ENGLISH_INSTRUCTS and item not in valid_items:
            valid_items.append(item)
    return ", ".join(valid_items)


def _safe_instruction(args):
    return _sanitize_instruction(args.instruct) or _voice_to_instruction(args.voice)


def _run_omnivoice(args):
    try:
        import soundfile as sf
        import torch
        from omnivoice.models.omnivoice import OmniVoice
    except Exception as exc:
        raise RuntimeError(
            "Python package 'omnivoice' is not available. Install/build with the real OmniVoice package."
        ) from exc

    device = args.device or _best_device()
    dtype = torch.float16 if device == "cuda" else torch.float32
    model_name = args.model or DEFAULT_MODEL

    try:
        model = OmniVoice.from_pretrained(model_name, device_map=device, dtype=dtype)
    except TypeError:
        model = OmniVoice.from_pretrained(model_name, device_map=device)

    generation_kwargs = {
        "text": args.text,
        "language": args.language,
        "ref_audio": args.ref_audio,
        "ref_text": args.ref_text,
        "instruct": _safe_instruction(args),
        "duration": args.duration,
        "num_step": args.num_step,
        "guidance_scale": args.guidance_scale,
        "speed": args.speed,
        "t_shift": args.t_shift,
        "denoise": args.denoise,
        "postprocess_output": args.postprocess_output,
        "layer_penalty_factor": args.layer_penalty_factor,
        "position_temperature": args.position_temperature,
        "class_temperature": args.class_temperature,
    }

    audios = model.generate(**generation_kwargs)
    sf.write(args.output, audios[0], model.sampling_rate)
    return True


def _snapshot_download(model, local_files_only=False):
    try:
        from huggingface_hub import snapshot_download
    except Exception as exc:
        raise RuntimeError("huggingface_hub is required to manage OmniVoice model downloads.") from exc

    return snapshot_download(
        repo_id=model or DEFAULT_MODEL,
        local_files_only=local_files_only,
    )


def _powershell_quote(value):
    return "'" + value.replace("'", "''") + "'"


def _run_windows_speech_fallback(text, voice, speed, output):
    if os.name != "nt":
        return False

    rate = max(-10, min(10, int(round((speed - 1.0) * 5))))
    text_b64 = base64.b64encode(text.encode("utf-8")).decode("ascii")
    output_path = os.path.abspath(output)

    ps_script = f"""
Add-Type -AssemblyName System.Speech
$text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('{text_b64}'))
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = {_powershell_quote(voice)}
if ($voice -and $voice.Trim().Length -gt 0) {{
  $match = $synth.GetInstalledVoices() | Where-Object {{
    $_.VoiceInfo.Name -like "*$voice*" -or
    $_.VoiceInfo.Culture.Name -like "*$voice*" -or
    $_.VoiceInfo.Gender.ToString() -like "*$voice*"
  }} | Select-Object -First 1
  if ($match) {{ $synth.SelectVoice($match.VoiceInfo.Name) }}
}}
$synth.Rate = {rate}
$synth.SetOutputToWaveFile({_powershell_quote(output_path)})
$synth.Speak($text)
$synth.Dispose()
"""

    encoded = base64.b64encode(ps_script.encode("utf-16le")).decode("ascii")
    try:
        result = subprocess.run(
            ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
            timeout=60,
        )
        return result.returncode == 0 and os.path.exists(output_path) and os.path.getsize(output_path) > 44
    except Exception:
        return False


def _write_debug_fallback_wav(text, speed, output):
    sample_rate = 22050
    amplitude = 0.28
    safe_speed = max(0.5, min(1.8, speed))
    unit = 0.055 / safe_speed
    pause = 0.018 / safe_speed

    frames = []
    for index, char in enumerate(text.strip() or " "):
        if char.isspace():
            frames.extend([0] * int(sample_rate * pause * 3))
            continue

        freq = 175 + (ord(char) % 42) * 9 + (index % 5) * 7
        count = max(120, int(sample_rate * unit))
        for i in range(count):
            t = i / sample_rate
            envelope = min(1.0, i / max(1, count * 0.12), (count - i) / max(1, count * 0.18))
            value = math.sin(2 * math.pi * freq * t) * envelope * amplitude
            value += math.sin(2 * math.pi * (freq * 1.9) * t) * envelope * amplitude * 0.22
            frames.append(int(max(-1.0, min(1.0, value)) * 32767))
        frames.extend([0] * int(sample_rate * pause))

    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(b"".join(struct.pack("<h", sample) for sample in frames))


def synthesize(args):
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    try:
        _run_omnivoice(args)
    except Exception as exc:
        if os.environ.get("OMNIVOICE_ALLOW_FALLBACK") != "1":
            raise
        print(f"OmniVoice failed, using fallback voice: {exc}", file=sys.stderr)
        if not _run_windows_speech_fallback(args.text, args.voice, args.speed, args.output):
            _write_debug_fallback_wav(args.text, args.speed, args.output)
    print(args.output)
    return 0


def list_voices(_args):
    voices = [
        "vi_female_premium",
        "vi_male_premium",
        "vi_young_female",
        "vi_soft_female",
    ]
    sys.stdout.write("\n".join(voices) + "\n")
    return 0


def model_status(args):
    try:
        path = _snapshot_download(args.model, local_files_only=True)
        print(f"READY {path}")
        return 0
    except Exception as exc:
        print(f"MISSING {args.model}: {exc}")
        return 2


def download_model(args):
    model = args.model or DEFAULT_MODEL
    print(f"START {model}", flush=True)
    path = _snapshot_download(model, local_files_only=False)
    print(f"DONE {path}", flush=True)
    return 0


def _str_bool(value):
    if isinstance(value, bool):
        return value
    return value.lower() in {"1", "true", "yes", "y", "on"}


def main():
    parser = argparse.ArgumentParser(prog="omnivoice-plugin")
    subparsers = parser.add_subparsers(dest="command", required=True)

    synth = subparsers.add_parser("synthesize")
    synth.add_argument("--text", required=True)
    synth.add_argument("--voice", default="vi_female_premium")
    synth.add_argument("--speed", type=float, default=1.0)
    synth.add_argument("--output", required=True)
    synth.add_argument("--model", default=DEFAULT_MODEL)
    synth.add_argument("--language", default="Vietnamese")
    synth.add_argument("--instruct", default=None)
    synth.add_argument("--ref-audio", dest="ref_audio", default=None)
    synth.add_argument("--ref-text", dest="ref_text", default=None)
    synth.add_argument("--device", default=None)
    synth.add_argument("--duration", type=float, default=None)
    synth.add_argument("--num-step", dest="num_step", type=int, default=32)
    synth.add_argument("--guidance-scale", dest="guidance_scale", type=float, default=2.0)
    synth.add_argument("--t-shift", dest="t_shift", type=float, default=0.1)
    synth.add_argument("--denoise", type=_str_bool, default=True)
    synth.add_argument("--postprocess-output", dest="postprocess_output", type=_str_bool, default=True)
    synth.add_argument("--layer-penalty-factor", dest="layer_penalty_factor", type=float, default=5.0)
    synth.add_argument("--position-temperature", dest="position_temperature", type=float, default=5.0)
    synth.add_argument("--class-temperature", dest="class_temperature", type=float, default=0.0)
    synth.set_defaults(func=synthesize)

    voices = subparsers.add_parser("list-voices")
    voices.set_defaults(func=list_voices)

    status = subparsers.add_parser("model-status")
    status.add_argument("--model", default=DEFAULT_MODEL)
    status.set_defaults(func=model_status)

    download = subparsers.add_parser("download-model")
    download.add_argument("--model", default=DEFAULT_MODEL)
    download.set_defaults(func=download_model)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
