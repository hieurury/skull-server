#!/usr/bin/env python3
"""Copy desktop configuration to A51 over SSH without exposing credentials."""
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[1]
identity = root / '.local/a51-deploy-key'
source = root / '.env'
if not identity.is_file() or not source.is_file():
    raise SystemExit('Missing desktop .env or deployment SSH key.')
text = source.read_text()
if not re.search(r'^MONGO_URI=[\"\']?mongodb\+srv://', text, re.M):
    raise SystemExit('Desktop MONGO_URI must contain the verified Atlas connection.')
# Run only one Telegram poller per bot. OAuth is enabled later with the public URL.
for name in ['TELEGRAM_ENABLED', 'GOOGLE_OAUTH_ENABLED']:
    pattern = rf'^{name}=.*$'
    if re.search(pattern, text, re.M):
        text = re.sub(pattern, name + '=false', text, flags=re.M)
    else:
        text += '\n' + name + '=false\n'
remote = r'''
set -eu
umask 077
project=/data/data/com.termux/files/home/data/programs/skull-server
cd "$project"
for pattern in '.env.backup.*' '.env.transfer.*'; do
    if ! grep -qxF "$pattern" .gitignore; then
        printf '\n%s\n' "$pattern" >> .gitignore
    fi
done
staged=$(mktemp "$project/.env.transfer.XXXXXX")
trap 'rm -f "$staged"' EXIT
cat > "$staged"
if [ -f .env ]; then
    backup=$(mktemp "$project/.env.backup.XXXXXX")
    cp .env "$backup"
    chmod 600 "$backup"
fi
chmod 600 "$staged"
mv "$staged" .env
printf '%s\n' 'A51 .env updated (mode 600); previous file backed up; Telegram and Google OAuth disabled.'
'''
result = subprocess.run(
    ['ssh', '-i', str(identity), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10',
     '-p', '8022', 'u0_a351@192.168.1.44', remote],
    input=text.encode(), check=False,
)
raise SystemExit(result.returncode)
