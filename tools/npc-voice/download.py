"""Download pinned, public, free weights to an authoring-only directory."""
import argparse, os
from pathlib import Path
# Prefer ordinary HTTP on environments where Xet transfer is unavailable.
os.environ.setdefault('HF_HUB_DISABLE_XET','1')
from huggingface_hub import snapshot_download
from catalog import MODELS
p=argparse.ArgumentParser();p.add_argument('--models',type=Path,required=True);args=p.parse_args()
for folder,model in MODELS.items():
 print(snapshot_download(model['id'],revision=model['revision'],local_dir=args.models/folder))
