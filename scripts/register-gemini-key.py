"""Collect the key via a native masked dialog; never echo it or put it in argv."""
import os
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
dialog = '''set keyDialogResult to display dialog "Google AI Studio의 무료 프로젝트 API 키를 붙여 넣으세요. 키는 이 컴퓨터의 비공개 파일에만 저장됩니다." with title "Neary · Gemini 키 등록" default answer "" with hidden answer buttons {"취소", "저장"} default button "저장" cancel button "취소"
return text returned of keyDialogResult'''
result = subprocess.run(['/usr/bin/osascript', '-e', dialog], capture_output=True, text=True)
if result.returncode:
    print('등록을 취소했습니다. 키는 저장하지 않았습니다.' if '-128' in result.stderr else '등록창을 열지 못했습니다. 키는 저장하지 않았습니다.')
    raise SystemExit(1)
key = result.stdout.strip()
key = re.sub(r'^(?:GEMINI_API_KEY|GOOGLE_API_KEY)\s*=\s*', '', key).strip().strip("\"'")
if not re.fullmatch(r'[A-Za-z0-9_.:-]{20,256}', key):
    print('API 키 형식을 확인해 주세요. 입력 내용은 저장하거나 출력하지 않았습니다.')
    raise SystemExit(1)
path = root / '.env.gemini.local'
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
try:
    os.fchmod(fd, 0o600)
    os.write(fd, ('GEMINI_API_KEY=' + key + '\n').encode())
finally:
    os.close(fd)
print('Gemini 키를 비공개 파일에 저장했습니다. 키 값은 출력하지 않았습니다.')
