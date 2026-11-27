import math
import time
import pytest
from pydantic import ValidationError
from backend.gateway import GatewayError, MavlinkGateway, M
from backend.models import Action, Connection, Mission
from .mock_autopilot import ProtocolVehicle, free_udp_port

def wait_for(fn,seconds=4):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        if fn():return
        time.sleep(.02)
    raise AssertionError('Timed out waiting for test telemetry')

@pytest.fixture(params=[False,True],ids=['ArduPilot-protocol','PX4-protocol'])
def link(request):
    port=free_udp_port();v=ProtocolVehicle(port,px4=request.param);g=MavlinkGateway(True)
    try:
        g.connect(Connection(endpoint=f'udpin:127.0.0.1:{port}',control=True))
        wait_for(lambda:g.telemetry['home'] is not None and g.telemetry['battery'] is not None)
        yield g,v
        assert v.failure is None
    finally:g._disconnect();v.close()

def plan(g):
    home=g.telemetry['home'];return Mission.model_validate(dict(version=1,name='Protocol mission',home=home,speed=8,waypoints=[dict(id='1',lat=home['lat']+.0003,lon=home['lon'],altitude=30,hold=2),dict(id='2',lat=home['lat'],lon=home['lon']+.0003,altitude=35,hold=0)]))

def test_telemetry_scaled_and_target_selected(link):
    g,v=link;t=g.snapshot()['telemetry']
    assert g.target==1 and g.component==1
    assert t['lat']==pytest.approx(30.3165) and t['lon']==pytest.approx(78.0322)
    assert t['absoluteAltitude']==650 and t['altitude']==0 and t['voltage']==16
    assert t['battery']==90 and t['landed'] is True and t['connected']

def test_command_cycle_and_px4_altitude_semantics(link):
    g,v=link
    with pytest.raises(GatewayError,match='Preflight'):g.command(Action(command='arm',target=1))
    g.command(Action(command='arm',target=1,preflight=True));wait_for(lambda:g.telemetry['armed'])
    g.command(Action(command='takeoff',target=1,altitude=30));wait_for(lambda:g.telemetry['altitude']==30)
    takeoff=[x for x in v.commands if x.command==M.MAV_CMD_NAV_TAKEOFF][-1]
    assert takeoff.param7==(680 if v.px4 else 30)
    with pytest.raises(GatewayError,match='ON_GROUND'):g.command(Action(command='disarm',target=1))
    g.command(Action(command='hold',target=1));assert g.telemetry['mode']=='LOITER'
    g.command(Action(command='rtl',target=1));g.command(Action(command='land',target=1));wait_for(lambda:not g.telemetry['armed'])

def test_mission_upload_has_correct_home_takeoff_speed_waypoints_and_rtl(link):
    g,v=link;r=g.upload(plan(g),1)
    assert r['accepted'] and g.uploaded
    ordered=[v.items[k] for k in sorted(v.items)]
    assert len(ordered)==(5 if v.px4 else 6)
    assert ordered[-1].command==M.MAV_CMD_NAV_RETURN_TO_LAUNCH
    first=0 if v.px4 else 1
    assert ordered[first].command==M.MAV_CMD_NAV_TAKEOFF
    assert ordered[first+1].command==M.MAV_CMD_DO_CHANGE_SPEED and ordered[first+1].param2==8
    assert ordered[first+2].x==round((30.3165+.0003)*1e7)
    g.command(Action(command='arm',target=1,preflight=True));wait_for(lambda:g.telemetry['armed'])
    with pytest.raises(GatewayError,match='Disarm'):g.upload(plan(g),1)
    g.command(Action(command='takeoff',target=1));wait_for(lambda:g.telemetry['landed'] is False)
    g.command(Action(command='mission',target=1));assert g.telemetry['mode']==('MISSION' if v.px4 else 'AUTO')

def test_rejected_command_is_not_claimed_success(link):
    g,v=link;v.reject=M.MAV_CMD_COMPONENT_ARM_DISARM
    with pytest.raises(GatewayError,match='MAV_RESULT_DENIED'):g.command(Action(command='arm',target=1,preflight=True))
    assert not g.telemetry['armed']

def test_command_retries_after_dropped_ack(link):
    g,v=link;v.drop_once=M.MAV_CMD_COMPONENT_ARM_DISARM
    g.command(Action(command='arm',target=1,preflight=True));assert v.dropped
    arm=[m for m in v.commands if m.command==M.MAV_CMD_COMPONENT_ARM_DISARM]
    assert len(arm)==2 and arm[1].confirmation==1

def test_identity_staleness_and_readonly_guards(link):
    g,v=link
    with pytest.raises(GatewayError,match='identity'):g.command(Action(command='arm',target=2,preflight=True))
    g.control=False
    with pytest.raises(GatewayError,match='disabled'):g.command(Action(command='arm',target=1,preflight=True))
    g.control=True;v.transmit=False;time.sleep(.2);g.heartbeat_time=time.monotonic()-5
    with pytest.raises(GatewayError,match='stale'):g.command(Action(command='arm',target=1,preflight=True))

def test_mission_geographic_validation(link):
    g,v=link;m=plan(g);m.home.lat+=.01
    with pytest.raises(GatewayError,match='home'):g.upload(m,1)
    m=plan(g);m.waypoints[0].lat+=.02
    with pytest.raises(GatewayError,match='radius'):g.upload(m,1)

def test_legacy_mission_request_protocol():
    port=free_udp_port();v=ProtocolVehicle(port,legacy=True);g=MavlinkGateway(True)
    try:
        g.connect(Connection(endpoint=f'udpin:127.0.0.1:{port}',control=True));wait_for(lambda:g.telemetry['home'] is not None)
        assert g.upload(plan(g),1)['accepted'];assert all(item.get_type()=='MISSION_ITEM' for item in v.items.values())
    finally:g._disconnect();v.close()

def test_endpoint_and_schema_rejections():
    for value in ['/etc/passwd','udp:0.0.0.0:14550','tcp:example.com:5760','udpin:127.0.0.1:99999','udpin:192.168.1.10:14550']:
        with pytest.raises(GatewayError):MavlinkGateway.validate_endpoint(value)
    for value in ['COM3','/dev/ttyACM0','/dev/ttyUSB1','udpin:127.0.0.1:14550','tcp:127.0.0.1:5760']:
        MavlinkGateway.validate_endpoint(value)
    with pytest.raises(ValidationError):Action(command='kill',target=1)
    with pytest.raises(ValidationError):Action(command='takeoff',target=1,altitude=float('nan'))

def test_only_one_transaction_allowed():
    g=MavlinkGateway(True)
    with g.transaction():
        with pytest.raises(GatewayError,match='progress'):
            with g.transaction():pass


def test_unknown_sensor_floats_are_json_safe():
    import json
    g=MavlinkGateway()
    g.telemetry['roll']=float('nan')
    g.telemetry['pitch']=float('inf')
    snapshot=g.snapshot()
    assert snapshot['telemetry']['roll'] is None
    assert snapshot['telemetry']['pitch'] is None
    json.dumps(snapshot,allow_nan=False)
