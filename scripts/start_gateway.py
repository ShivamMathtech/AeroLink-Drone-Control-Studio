"""Create a local virtual environment, install pinned packages, and run the gateway."""
import os
from pathlib import Path
import subprocess
import sys
import venv
ROOT=Path(__file__).resolve().parents[1]
if sys.version_info[:2] not in ((3,11),(3,12)):
    raise SystemExit('Install Python 3.11 or 3.12 for the MAVLink gateway. Then run py -3.12 scripts/start_gateway.py on Windows.')
os.chdir(ROOT)
folder=ROOT/'.venv'
python=folder/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
try:
    if not python.exists():
        print('Creating gateway environment...');venv.create(folder,with_pip=True)
    subprocess.run([str(python),'-m','pip','install','-r',str(ROOT/'backend/requirements.txt')],check=True)
    env=os.environ.copy()
    if '--control' in sys.argv:env['ENABLE_FLIGHT_COMMANDS']='1'
    subprocess.run([str(python),'-m','backend.app'],env=env,check=True)
except (KeyboardInterrupt,subprocess.CalledProcessError) as exc:
    if isinstance(exc,subprocess.CalledProcessError):raise SystemExit(f'Gateway setup or run failed with exit code {exc.returncode}. See the message above.')
