"""One receive thread owns the MAVLink parser. Requests serialize transactions.
Telemetry is authoritative; ACK acceptance never fabricates a flight state.
"""
import copy
import math
import os
import re
import threading
import time
import uuid
from collections import deque
from contextlib import contextmanager
from pymavlink import mavutil
from .models import Action, Connection, Mission, distance

M = mavutil.mavlink

class GatewayError(Exception):
    pass


def empty_telemetry():
    return dict.fromkeys(['lat','lon','altitude','absoluteAltitude','speed','verticalSpeed','heading','roll','pitch','battery','voltage','satellites','fix','home','landed'], None) | dict(armed=False,mode='DISCONNECTED',autopilot='Unknown',linkAge=999,positionAge=999,flightTime=0,missionIndex=0,connected=False)


class MavlinkGateway:
    def __init__(self, allow_commands=False, max_radius=600):
        self.allow_commands = allow_commands
        self.max_radius = max_radius
        self.lock = threading.RLock()
        self.send_lock = threading.Lock()
        self.operation = threading.Lock()
        self.condition = threading.Condition(self.lock)
        self.conn = None
        self.stop = threading.Event()
        self.worker = None
        self.telemetry = empty_telemetry()
        self.events = deque(maxlen=160)
        self.messages = deque(maxlen=600)
        self.target = 0
        self.component = 0
        self.autopilot = None
        self.heartbeat_time = 0.0
        self.position_time = 0.0
        self.gps_time = 0.0
        self.battery_time = 0.0
        self.landed_time = 0.0
        self.control = False
        self.endpoint = ''
        self.armed_at = None
        self.uploaded = False
        self.uploaded_mission = None
        self.error = ''
        self.takeoff_pending = False
        self.airborne_seen = False
        self.audit = lambda event: None

    def event(self, text, level='info'):
        event = dict(id=str(uuid.uuid4()), time=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()), level=level, text=text)
        with self.lock:
            self.events.appendleft(event)
        self.audit(event)

    @contextmanager
    def transaction(self):
        if not self.operation.acquire(blocking=False):
            raise GatewayError('Another command or connection operation is in progress.')
        try:
            yield
        finally:
            self.operation.release()

    @staticmethod
    def validate_endpoint(endpoint):
        # Deliberately excludes arbitrary filesystem paths and broadcast binds.
        if re.fullmatch(r'(udpin|udpout|tcp):(?:127\.0\.0\.1|localhost|(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){1,3}):\d{1,5}', endpoint):
            host, port = endpoint.rsplit(':',2)[1:]
            if not 1 <= int(port) <= 65535:
                raise GatewayError('Invalid port.')
            if endpoint.startswith('udpin:') and host not in ('127.0.0.1','localhost'):
                raise GatewayError('UDP listeners bind to loopback. Route incoming telemetry to 127.0.0.1.')
            return
        if re.fullmatch(r'COM\d{1,3}|/dev/(ttyACM|ttyUSB)\d{1,3}|/dev/cu\.[A-Za-z0-9_-]+',endpoint):
            return
        raise GatewayError('Use udpin:127.0.0.1:14550, a local/private tcp or udpout endpoint, COM3, or a supported serial device.')

    def connect(self, config:Connection):
        with self.transaction():
            if self.conn is not None:
                raise GatewayError('Disconnect the current link before opening another.')
            self.validate_endpoint(config.endpoint)
            if config.control and not self.allow_commands:
                raise GatewayError('Gateway started in telemetry-only mode. Restart with ENABLE_FLIGHT_COMMANDS=1 to enable commands.')
            with self.lock:
                self.telemetry = empty_telemetry()
                self.target = self.component = 0
                self.messages.clear()
                self.heartbeat_time = self.position_time = self.gps_time = self.battery_time = self.landed_time = 0
                self.armed_at = None
                self.control = config.control
                self.endpoint = config.endpoint
                self.uploaded = False
                self.uploaded_mission = None
                self.takeoff_pending = False
                self.airborne_seen = False
                self.error = ''
            self.stop.clear()
            try:
                self.conn = mavutil.mavlink_connection(config.endpoint, baud=config.baud, source_system=255, source_component=190, autoreconnect=False, dialect='ardupilotmega')
                self.worker = threading.Thread(target=self._read_loop,daemon=True,name='mavlink-receiver')
                self.worker.start()
                with self.condition:
                    self.condition.wait_for(lambda: bool(self.target) or bool(self.error), timeout=12)
                if not self.target:
                    raise GatewayError(self.error or 'No PX4/ArduPilot multicopter heartbeat received in 12 seconds. Check endpoint and forwarding.')
                self._request_streams()
                self.event(f'Connected to {self.telemetry["autopilot"]}, system {self.target}.', 'success')
                return self.snapshot()
            except Exception as exc:
                self._disconnect()
                raise GatewayError(str(exc)) from exc

    def _disconnect(self):
        self.stop.set()
        if self.worker and self.worker is not threading.current_thread():
            self.worker.join(timeout=2)
        with self.send_lock:
            if self.conn:
                self.conn.close()
            self.conn = None
        with self.lock:
            self.target = self.component = 0
            self.control = False
            self.uploaded = False
            self.uploaded_mission = None
            self.telemetry['connected'] = False
            self.telemetry['mode'] = 'DISCONNECTED'

    def disconnect(self):
        with self.transaction():
            self._disconnect()
            self.event('MAVLink connection closed. This does not command the vehicle.')

    def snapshot(self):
        now=time.monotonic()
        with self.lock:
            t=copy.deepcopy(self.telemetry)
            for key,value in t.items():
                if isinstance(value,float) and not math.isfinite(value):t[key]=None
            t['linkAge']=round(now-self.heartbeat_time,2) if self.heartbeat_time else 999
            t['positionAge']=round(now-self.position_time,2) if self.position_time else 999
            t['connected']=bool(self.conn and self.target and t['linkAge']<=3 and not self.error)
            if self.armed_at is not None:
                t['flightTime']=now-self.armed_at
            return dict(telemetry=t, events=list(self.events), info=dict(target=self.target,component=self.component,commandsEnabled=self.control and self.allow_commands,missionUploaded=self.uploaded,uploadedMission=copy.deepcopy(self.uploaded_mission),endpoint=self.endpoint,error=self.error,planningRadius=self.max_radius))

    def _send(self, method, *args):
        with self.send_lock:
            if not self.conn:
                raise GatewayError('No active MAVLink connection.')
            getattr(self.conn.mav,method)(*args)

    def _request_streams(self):
        # Requests are serialized before user commands. ACK ID 511 is distinct.
        self._send('request_data_stream_send',self.target,self.component,M.MAV_DATA_STREAM_ALL,5,1)
        for msgid, hz in [(0,1),(1,1),(24,2),(30,5),(33,5),(42,2),(242,1),(245,2)]:
            self._send('command_long_send',self.target,self.component,M.MAV_CMD_SET_MESSAGE_INTERVAL,0,msgid,int(1e6/hz),0,0,0,0,0)

    def _read_loop(self):
        last_heartbeat=0
        try:
            while not self.stop.is_set():
                if time.monotonic()-last_heartbeat>=1:
                    self._send('heartbeat_send',M.MAV_TYPE_GCS,M.MAV_AUTOPILOT_INVALID,0,0,M.MAV_STATE_ACTIVE)
                    last_heartbeat=time.monotonic()
                msg=self.conn.recv_match(blocking=True,timeout=0.1)
                if msg and msg.get_type()!='BAD_DATA':
                    self._process(msg)
        except Exception as exc:
            if not self.stop.is_set():
                with self.condition:
                    self.error=f'MAVLink transport failed: {exc}'
                    self.condition.notify_all()
                self.event(self.error,'error')

    def _process(self,msg):
        kind=msg.get_type(); now=time.monotonic()
        with self.condition:
            if kind=='HEARTBEAT' and not self.target:
                allowed_types={M.MAV_TYPE_QUADROTOR,M.MAV_TYPE_HEXAROTOR,M.MAV_TYPE_OCTOROTOR,M.MAV_TYPE_TRICOPTER,M.MAV_TYPE_COAXIAL}
                if not 1<=msg.get_srcSystem()<=254 or msg.autopilot not in (M.MAV_AUTOPILOT_ARDUPILOTMEGA,M.MAV_AUTOPILOT_PX4) or msg.type not in allowed_types:
                    return
                self.target=msg.get_srcSystem(); self.component=msg.get_srcComponent();self.autopilot=msg.autopilot
                self.conn.target_system=self.target;self.conn.target_component=self.component
            if not self.target or msg.get_srcSystem()!=self.target or msg.get_srcComponent()!=self.component:
                return
            t=self.telemetry
            if kind=='HEARTBEAT':
                self.heartbeat_time=now;t['armed']=bool(msg.base_mode&M.MAV_MODE_FLAG_SAFETY_ARMED)
                t['mode']=mavutil.mode_string_v10(msg)
                t['autopilot']='PX4' if self.autopilot==M.MAV_AUTOPILOT_PX4 else 'ArduPilot'
                if t['armed'] and self.armed_at is None:self.armed_at=now
                if not t['armed'] and self.armed_at is not None:
                    t['flightTime']=now-self.armed_at;self.armed_at=None
            elif kind=='GLOBAL_POSITION_INT':
                self.position_time=now
                t.update(lat=msg.lat/1e7,lon=msg.lon/1e7,altitude=msg.relative_alt/1000,absoluteAltitude=msg.alt/1000,speed=math.hypot(msg.vx,msg.vy)/100,verticalSpeed=-msg.vz/100,heading=None if msg.hdg==65535 else msg.hdg/100)
            elif kind=='ATTITUDE':
                t.update(roll=math.degrees(msg.roll),pitch=math.degrees(msg.pitch))
            elif kind=='GPS_RAW_INT':
                self.gps_time=now;t.update(fix=msg.fix_type,satellites=None if msg.satellites_visible==255 else msg.satellites_visible)
            elif kind=='SYS_STATUS':
                self.battery_time=now;t.update(battery=None if msg.battery_remaining<0 else msg.battery_remaining,voltage=None if msg.voltage_battery==65535 else msg.voltage_battery/1000)
            elif kind=='EXTENDED_SYS_STATE':
                self.landed_time=now;t['landed']=True if msg.landed_state==M.MAV_LANDED_STATE_ON_GROUND else False if msg.landed_state in (M.MAV_LANDED_STATE_IN_AIR,M.MAV_LANDED_STATE_TAKEOFF,M.MAV_LANDED_STATE_LANDING) else None
                if t['landed'] is False:self.airborne_seen=True
                elif t['landed'] is True and self.airborne_seen:
                    self.takeoff_pending=False;self.airborne_seen=False
            elif kind=='HOME_POSITION':
                t['home']=dict(lat=msg.latitude/1e7,lon=msg.longitude/1e7)
            elif kind=='MISSION_CURRENT':
                t['missionIndex']=msg.seq
            elif kind=='STATUSTEXT':
                self.event(str(msg.text),'warning' if msg.severity<=4 else 'info')
            # Do not accept ACKs/request packets addressed to another ground station.
            if kind in ('COMMAND_ACK','MISSION_REQUEST','MISSION_REQUEST_INT','MISSION_ACK'):
                if getattr(msg,'target_system',255) not in (0,255) or getattr(msg,'target_component',190) not in (0,190):return
                if getattr(msg,'mission_type',0)!=0:return
                self.messages.append((now,msg))
            self.condition.notify_all()

    def _wait(self,kinds,since,timeout,predicate=lambda _:True):
        deadline=time.monotonic()+timeout
        with self.condition:
            while time.monotonic()<deadline:
                for stamp,msg in self.messages:
                    if stamp>=since and msg.get_type() in kinds and predicate(msg):
                        return stamp,msg
                if self.error or self.stop.is_set():raise GatewayError(self.error or 'Connection closed.')
                self.condition.wait(timeout=max(0,deadline-time.monotonic()))
        return None

    def _ready(self,target,position=False):
        snap=self.snapshot();t=snap['telemetry']
        if not self.allow_commands or not self.control:raise GatewayError('Flight commands are disabled for this connection.')
        if not t['connected'] or target!=self.target:raise GatewayError('Vehicle identity changed or heartbeat is stale. Reconnect and review the target.')
        if position and (t['positionAge']>3 or t['fix'] is None or t['fix']<3 or time.monotonic()-self.gps_time>5):raise GatewayError('A fresh global position and 3D GPS fix are required.')
        return t

    def _command(self,command,params):
        since=time.monotonic()
        for retry in range(3):
            self._send('command_long_send',self.target,self.component,command,retry,*params)
            response=self._wait({'COMMAND_ACK'},since,2,lambda m:m.command==command)
            if not response:continue
            stamp,ack=response
            if ack.result==M.MAV_RESULT_IN_PROGRESS:
                response=self._wait({'COMMAND_ACK'},stamp+1e-7,10,lambda m:m.command==command and m.result!=M.MAV_RESULT_IN_PROGRESS)
                if not response:raise GatewayError('Command still in progress; final acknowledgement timed out. Inspect telemetry before retrying.')
                _,ack=response
            if ack.result!=M.MAV_RESULT_ACCEPTED:
                name=M.enums['MAV_RESULT'].get(ack.result)
                raise GatewayError(f'Autopilot rejected command: {name.name if name else ack.result}.')
            return
        raise GatewayError('Command acknowledgement timed out. Outcome is unknown; inspect telemetry before retrying.')

    def _mode(self,mode):
        if self.autopilot==M.MAV_AUTOPILOT_PX4:
            base,main,sub=mavutil.px4_map[mode];params=[base,main,sub,0,0,0,0]
        else:
            mapping=self.conn.mode_mapping()
            if not mapping or mode not in mapping:raise GatewayError(f'Unsupported mode: {mode}')
            params=[M.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED,mapping[mode],0,0,0,0,0]
        self._command(M.MAV_CMD_DO_SET_MODE,params)
        deadline=time.monotonic()+4
        with self.condition:
            while self.telemetry['mode'].upper()!=mode and time.monotonic()<deadline:
                self.condition.wait(timeout=0.2)
            if self.telemetry['mode'].upper()!=mode:
                raise GatewayError('Mode was acknowledged but not confirmed by a heartbeat. Inspect vehicle state.')

    def command(self,action:Action):
        with self.transaction():
            t=self._ready(action.target,position=action.command in ('arm','takeoff','hold','rtl','mission'))
            cmd=action.command
            if cmd=='arm':
                if t['armed']:raise GatewayError('Vehicle is already armed.')
                if not action.preflight:raise GatewayError('Preflight checklist is required.')
                if t['landed'] is not True or time.monotonic()-self.landed_time>5:raise GatewayError('Fresh landed-state telemetry is required to arm.')
                if t['battery'] is None or t['battery']<25 or time.monotonic()-self.battery_time>5:raise GatewayError('Fresh battery telemetry at or above 25% is required.')
                if self.autopilot==M.MAV_AUTOPILOT_ARDUPILOTMEGA:self._mode('GUIDED')
                self._command(M.MAV_CMD_COMPONENT_ARM_DISARM,[1,0,0,0,0,0,0])
            elif cmd=='disarm':
                if self.takeoff_pending or t['landed'] is not True or time.monotonic()-self.landed_time>3 or t['positionAge']>3 or t['altitude'] is None or abs(t['altitude'])>1 or abs(t['verticalSpeed'] or 0)>.5:raise GatewayError('Disarm requires fresh ON_GROUND telemetry and a stationary position near home altitude. Forced disarm is not supported.')
                self._command(M.MAV_CMD_COMPONENT_ARM_DISARM,[0,0,0,0,0,0,0])
            else:
                if not t['armed']:raise GatewayError('Vehicle is not armed.')
                if cmd=='takeoff':
                    if t['landed'] is not True or time.monotonic()-self.landed_time>3:raise GatewayError('Takeoff requires fresh ON_GROUND telemetry.')
                    if t['altitude'] is None or t['altitude']+action.altitude>120:raise GatewayError('Requested takeoff would exceed 120 m above home.')
                    if self.autopilot==M.MAV_AUTOPILOT_ARDUPILOTMEGA:
                        self._mode('GUIDED');params=[0,0,0,0,0,0,t['altitude']+action.altitude]
                    else:
                        # PX4 COMMAND_LONG NAV_TAKEOFF altitude is AMSL.
                        if t['absoluteAltitude'] is None:raise GatewayError('Absolute altitude is unavailable.')
                        params=[0,0,0,float('nan'),float('nan'),float('nan'),t['absoluteAltitude']+action.altitude]
                    self._command(M.MAV_CMD_NAV_TAKEOFF,params)
                    self.takeoff_pending=True
                elif cmd=='hold':self._mode('LOITER')
                elif cmd=='rtl':self._command(M.MAV_CMD_NAV_RETURN_TO_LAUNCH,[0]*7)
                elif cmd=='land':
                    self._command(M.MAV_CMD_NAV_LAND,[0,0,0,float('nan'),0,0,0] if self.autopilot==M.MAV_AUTOPILOT_ARDUPILOTMEGA else [0,0,0,float('nan'),float('nan'),float('nan'),0])
                elif cmd=='mission':
                    if not self.uploaded:raise GatewayError('Upload and receive an accepted mission acknowledgement first.')
                    if t['altitude'] is None or t['altitude']<5 or t['landed'] is not False:raise GatewayError('Take off to at least 5 m before mission start.')
                    self._mode('MISSION' if self.autopilot==M.MAV_AUTOPILOT_PX4 else 'AUTO')
            self.event(f'{cmd.upper()} acknowledged by system {self.target}; observe telemetry for completion.','success')
            return dict(accepted=True,command=cmd)

    def upload(self,mission:Mission,target:int):
        with self.transaction():
            t=self._ready(target,position=True)
            if t['armed']:raise GatewayError('Disarm before replacing the mission.')
            if t['home'] is None:raise GatewayError('Wait for HOME_POSITION before uploading.')
            home=t['home'];raw=mission.model_dump()
            if distance(home,raw['home'])>5:raise GatewayError('Mission home must match the autopilot home within 5 m. Rebase your plan.')
            if any(distance(home,p)>self.max_radius for p in raw['waypoints']):raise GatewayError('A waypoint exceeds the gateway planning radius.')
            self.uploaded=False
            items=[]
            if self.autopilot==M.MAV_AUTOPILOT_ARDUPILOTMEGA:
                # ArduPilot reserves sequence 0 for the home item.
                items.append((M.MAV_CMD_NAV_WAYPOINT,0,0,0,0,home['lat'],home['lon'],0))
            items.append((M.MAV_CMD_NAV_TAKEOFF,0,0,0,float('nan'),home['lat'],home['lon'],raw['waypoints'][0]['altitude']))
            items.append((M.MAV_CMD_DO_CHANGE_SPEED,1,mission.speed,-1,0,0,0,0))
            for p in raw['waypoints']:
                items.append((M.MAV_CMD_NAV_WAYPOINT,p['hold'],2,0,float('nan'),p['lat'],p['lon'],p['altitude']))
            items.append((M.MAV_CMD_NAV_RETURN_TO_LAUNCH,0,0,0,0,0,0,0))
            since=time.monotonic(); last_send=lambda:self._send('mission_count_send',self.target,self.component,len(items))
            last_send(); retries=0; sent=set(); deadline=time.monotonic()+35
            while time.monotonic()<deadline:
                response=self._wait({'MISSION_REQUEST_INT','MISSION_REQUEST','MISSION_ACK'},since,1.5)
                if not response:
                    retries+=1
                    if retries>5:break
                    last_send();continue
                stamp,msg=response;since=stamp+1e-7;retries=0
                if msg.get_type()=='MISSION_ACK':
                    if msg.type!=M.MAV_MISSION_ACCEPTED:raise GatewayError(f'Mission rejected by autopilot (MAV_MISSION_RESULT={msg.type}).')
                    if len(sent)!=len(items):raise GatewayError('Premature mission acknowledgement; upload not confirmed.')
                    self.uploaded=True;self.uploaded_mission=raw;self.event(f'Mission uploaded: {mission.name}, {len(items)} protocol items.','success')
                    return dict(accepted=True,items=len(items))
                seq=msg.seq
                if not 0<=seq<len(items):raise GatewayError('Autopilot requested an invalid mission sequence.')
                command,p1,p2,p3,p4,lat,lon,alt=items[seq]
                integer=msg.get_type()=='MISSION_REQUEST_INT'
                frame=(M.MAV_FRAME_GLOBAL_RELATIVE_ALT_INT if integer else M.MAV_FRAME_GLOBAL_RELATIVE_ALT) if command in (M.MAV_CMD_NAV_WAYPOINT,M.MAV_CMD_NAV_TAKEOFF) else M.MAV_FRAME_MISSION
                args=(self.target,self.component,seq,frame,command,0,1,p1,p2,p3,p4,round(lat*1e7) if integer else lat,round(lon*1e7) if integer else lon,alt)
                method='mission_item_int_send' if integer else 'mission_item_send'
                last_send=lambda method=method,args=args:self._send(method,*args)
                last_send();sent.add(seq)
            self._send('mission_ack_send',self.target,self.component,M.MAV_MISSION_OPERATION_CANCELLED)
            raise GatewayError('Mission upload timed out. Mission state is unconfirmed; retry while disarmed.')
