"""Consistent listening level for generated voices; no pitch/timbre transformation."""
import argparse, subprocess
from pathlib import Path
import imageio_ffmpeg
from catalog import ROOT, write_catalog
p=argparse.ArgumentParser();p.add_argument('--work',type=Path,required=True);args=p.parse_args()
for dst in (ROOT/'public/audio/npcs').glob('*/*.m4a'):
 src=args.work/dst.parent.name/(dst.stem+'.wav')
 subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-nostdin','-v','error','-y','-i',str(src),'-ac','1','-af','loudnorm=I=-23:LRA=7:TP=-2','-ar','24000','-c:a','aac','-b:a','48k','-movflags','+faststart',str(dst)],check=True)
write_catalog(args.work)
