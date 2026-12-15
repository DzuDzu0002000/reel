# Nhận dạng giọng nói trên máy, có thời gian từng chữ. Affiliate Studio gọi file này khi tạo phụ đề bằng Whisper.
# Cần cài một lần:  pip install faster-whisper
# Cách chạy:        python tools/whisper_words.py audio.wav [vi] [small|medium|large-v3]
# Kết quả (dòng cuối stdout): [{"w": "chữ", "s": 0.12, "e": 0.40}, ...]
import json, sys

from faster_whisper import WhisperModel

audio = sys.argv[1]
lang = sys.argv[2] if len(sys.argv) > 2 else 'vi'
size = sys.argv[3] if len(sys.argv) > 3 else 'small'
print(f'Đang nạp mô hình {size} (lần đầu sẽ tải về)...', file=sys.stderr, flush=True)
model = WhisperModel(size, device='cpu', compute_type='int8')
segs, info = model.transcribe(audio, language=None if lang == 'auto' else lang, word_timestamps=True, vad_filter=True, beam_size=5)
words = []
for s in segs:
    for w in (s.words or []):
        t = w.word.strip()
        if t:
            words.append({'w': t, 's': round(w.start, 3), 'e': round(w.end, 3)})
    print(f'  {s.end:.1f}s', file=sys.stderr, flush=True)
print(json.dumps(words, ensure_ascii=False))
