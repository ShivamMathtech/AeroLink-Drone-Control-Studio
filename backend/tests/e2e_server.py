"""Browser test fixture only. No physical-drone connection."""
import os
import tempfile
os.environ['DRONE_API_TOKEN']='browser-protocol-test-token-123456789'
os.environ['ENABLE_FLIGHT_COMMANDS']='1'
os.environ['AEROLINK_DATA']=tempfile.mkdtemp(prefix='aerolink-browser-test-')
from .mock_autopilot import ProtocolVehicle
from backend.app import app
import uvicorn

if __name__=='__main__':
    vehicle=ProtocolVehicle(14680,px4=os.getenv('TEST_AUTOPILOT')=='PX4')
    try:uvicorn.run(app,host='127.0.0.1',port=8766,log_level='warning')
    finally:vehicle.close()
