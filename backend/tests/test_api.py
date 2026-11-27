import os
import tempfile
os.environ.setdefault('DRONE_API_TOKEN','test-token-only-for-automated-tests-123456')
os.environ.setdefault('AEROLINK_DATA',tempfile.mkdtemp(prefix='aerolink-api-test-'))
from fastapi.testclient import TestClient
from backend.app import app,TOKEN

def test_health_auth_and_validation():
    with TestClient(app) as c:
        assert c.get('/api/health').status_code==200
        assert c.get('/api/state').status_code==401
        headers={'Authorization':'Bearer '+TOKEN}
        assert c.get('/api/state',headers=headers).status_code==200
        assert c.post('/api/command',headers=headers,json={'command':'kill','target':1}).status_code==422
        assert c.post('/api/command',headers=headers,json={'command':'arm','target':1,'preflight':True}).status_code==409
        assert c.get('/api/state',headers=headers|{'Origin':'https://untrusted.example'}).status_code==403
        assert c.post('/api/connect',headers=headers|{'Content-Length':'250001'},content='{}').status_code==413

def test_websocket_authentication_and_state():
    with TestClient(app) as c:
        with c.websocket_connect('/ws',headers={'Origin':'http://127.0.0.1:5173'}) as ws:
            ws.send_json({'token':TOKEN});data=ws.receive_json();assert data['telemetry']['connected'] is False
        with c.websocket_connect('/ws',headers={'Origin':'http://127.0.0.1:5173'}) as ws:
            ws.send_json({'token':'wrong'});assert ws.receive()['code']==4401
