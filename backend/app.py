import asyncio
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import time
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .gateway import GatewayError, MavlinkGateway
from .models import Action, Connection, Upload
from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parents[1]/'.env')

DATA=Path(os.getenv('AEROLINK_DATA',str(Path(__file__).parent/'data')))
DATA.mkdir(parents=True,exist_ok=True)

def load_token():
    supplied=os.getenv('DRONE_API_TOKEN')
    if supplied:
        if len(supplied)<24:raise RuntimeError('DRONE_API_TOKEN must have at least 24 characters.')
        return supplied
    path=DATA/'gateway-token.txt'
    if not path.exists():
        path.write_text(secrets.token_urlsafe(32));path.chmod(0o600)
    return path.read_text().strip()

TOKEN=load_token()
ORIGINS=[v.strip() for v in os.getenv('ALLOWED_ORIGINS','http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173,http://127.0.0.1:8765').split(',') if v.strip()]
gateway=MavlinkGateway(os.getenv('ENABLE_FLIGHT_COMMANDS','0')=='1',float(os.getenv('PLANNING_RADIUS_METRES','600')))

def audit(event):
    with sqlite3.connect(DATA/'audit.sqlite3') as db:
        db.execute('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, time TEXT, level TEXT, text TEXT)')
        db.execute('INSERT OR IGNORE INTO events VALUES (?,?,?,?)',(event['id'],event['time'],event['level'],event['text']))
        db.execute('DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY rowid DESC LIMIT 10000)')

gateway.audit=audit

@asynccontextmanager
async def lifespan(_):
    yield
    gateway._disconnect()

app=FastAPI(title='AeroLink local MAVLink gateway',version='1.0.0',lifespan=lifespan)
app.add_middleware(CORSMiddleware,allow_origins=ORIGINS,allow_methods=['GET','POST'],allow_headers=['Authorization','Content-Type'])

@app.middleware('http')
async def protect_request(request:Request,call_next):
    origin=request.headers.get('origin')
    if origin and origin not in ORIGINS:return JSONResponse({'detail':'Origin is not allowed.'},403)
    try:
        length=int(request.headers.get('content-length','0') or 0)
    except ValueError:
        return JSONResponse({'detail':'Invalid Content-Length.'},400)
    if length>250000:return JSONResponse({'detail':'Request exceeds 250 KB.'},413)
    if request.method=='POST' and len(await request.body())>250000:return JSONResponse({'detail':'Request exceeds 250 KB.'},413)
    return await call_next(request)

def auth(authorization:str=Header(default='')):
    if not hmac.compare_digest(authorization,'Bearer '+TOKEN):raise HTTPException(401,'A valid gateway token is required.')

@app.exception_handler(GatewayError)
async def gateway_error(_,exc):
    gateway.event(str(exc),'error')
    return JSONResponse({'detail':str(exc)},409)

@app.get('/api/health')
def health():return {'status':'ok','service':'AeroLink local gateway','version':'1.0.0'}

@app.get('/api/state',dependencies=[Depends(auth)])
def state():return gateway.snapshot()

@app.post('/api/connect',dependencies=[Depends(auth)])
def connect(config:Connection):return gateway.connect(config)

@app.post('/api/disconnect',dependencies=[Depends(auth)])
def disconnect():
    gateway.disconnect();return {'disconnected':True}

@app.post('/api/command',dependencies=[Depends(auth)])
def command(action:Action):return gateway.command(action)

@app.post('/api/mission',dependencies=[Depends(auth)])
def upload(body:Upload):return gateway.upload(body.mission,body.target)

@app.get('/api/audit',dependencies=[Depends(auth)])
def events():
    if not (DATA/'audit.sqlite3').exists():return {'events':[]}
    with sqlite3.connect(DATA/'audit.sqlite3') as db:
        db.row_factory=sqlite3.Row
        rows=db.execute('SELECT * FROM events ORDER BY rowid DESC LIMIT 200').fetchall()
    return {'events':[dict(r) for r in rows]}

@app.websocket('/ws')
async def websocket(ws:WebSocket):
    if ws.headers.get('origin') not in ORIGINS:
        await ws.close(code=4403);return
    await ws.accept()
    try:
        hello=await asyncio.wait_for(ws.receive_json(),timeout=5)
        if not isinstance(hello,dict) or not hmac.compare_digest(str(hello.get('token','')),TOKEN):
            await ws.close(code=4401);return
        while True:
            await ws.send_json(gateway.snapshot())
            await asyncio.sleep(0.2)
    except (WebSocketDisconnect, asyncio.TimeoutError, RuntimeError):
        return

if __name__=='__main__':
    import uvicorn
    print('\nAeroLink gateway: http://127.0.0.1:8765')
    print('Gateway token:',TOKEN)
    print('Commands:', 'ENABLED (also opt in per connection)' if gateway.allow_commands else 'READ ONLY')
    print('Keep this terminal open. Token is also in backend/data/gateway-token.txt.\n')
    uvicorn.run(app,host='127.0.0.1',port=8765,ws_max_size=4096)
