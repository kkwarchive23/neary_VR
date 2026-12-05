"""One-time pinned downloads. No model files enter public/, dist/ or Git."""
import argparse, json, os
from pathlib import Path
os.environ.setdefault('HF_HUB_DISABLE_XET', '1')
from huggingface_hub import snapshot_download

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--models', type=Path, required=True)
    p.add_argument('--only', nargs='+', choices=['chat','stt','base'])
    args = p.parse_args()
    for folder, spec in json.loads(Path(__file__).with_name('models.json').read_text()).items():
        if args.only and folder not in args.only:
            continue
        print(snapshot_download(spec['id'], revision=spec['revision'], local_dir=args.models/folder,
            allow_patterns=['*.json','*.safetensors','*.npz','*.txt','*.tiktoken','*.jinja','README.md','LICENSE*']), flush=True)
