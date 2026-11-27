"""MAVLink protocol fixture, NOT a flight simulator or autopilot firmware."""
import socket
import threading
import time
from pymavlink import mavutil
M=mavutil.mavlink

def free_udp_port():
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as sock:
        sock.bind(('127.0.0.1',0));return sock.getsockname()[1]

class ProtocolVehicle:
    def __init__(self,port,px4=False,legacy=False):
        self.conn=mavutil.mavlink_connection(f'udpout:127.0.0.1:{port}',source_system=1,source_component=1,dialect='ardupilotmega')
        self.px4=px4;self.legacy=legacy;self.armed=False;self.altitude=0;self.custom=(4<<16)|(3<<24) if px4 else 0;self.base=M.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED
        self.items={};self.count=0;self.commands=[];self.reject=None;self.drop_once=None;self.dropped=False;self.running=True;self.transmit=True;self.failure=None
        self.thread=threading.Thread(target=self.loop,daemon=True);self.thread.start()
    def telemetry(self):
        m=self.conn.mav
        m.heartbeat_send(M.MAV_TYPE_QUADROTOR,M.MAV_AUTOPILOT_PX4 if self.px4 else M.MAV_AUTOPILOT_ARDUPILOTMEGA,self.base|(M.MAV_MODE_FLAG_SAFETY_ARMED if self.armed else 0),self.custom,M.MAV_STATE_ACTIVE)
        m.global_position_int_send(1000,303165000,780322000,int((650+self.altitude)*1000),int(self.altitude*1000),0,0,0,9000)
        m.gps_raw_int_send(1000000,3,303165000,780322000,650000,100,100,0,0,18)
        m.sys_status_send(0,0,0,500,16000,100,90,0,0,0,0,0,0)
        m.attitude_send(1000,0,0,1.57,0,0,0)
        m.home_position_send(303165000,780322000,650000,0,0,0,[1,0,0,0],0,0,0)
        m.extended_sys_state_send(0,M.MAV_LANDED_STATE_IN_AIR if self.altitude>0 else M.MAV_LANDED_STATE_ON_GROUND)
    def request(self,seq):
        name='mission_request_send' if self.legacy else 'mission_request_int_send'
        getattr(self.conn.mav,name)(255,190,seq)
    def loop(self):
        last=0
        try:
            while self.running:
                if self.transmit and time.monotonic()-last>.15:self.telemetry();last=time.monotonic()
                msg=self.conn.recv_match(blocking=True,timeout=.02)
                if not msg:continue
                kind=msg.get_type()
                if kind=='COMMAND_LONG':
                    self.commands.append(msg)
                    if self.drop_once==msg.command and not self.dropped:self.dropped=True;continue
                    if self.reject==msg.command:self.conn.mav.command_ack_send(msg.command,M.MAV_RESULT_DENIED);continue
                    if msg.command==M.MAV_CMD_DO_SET_MODE:
                        self.custom=(int(msg.param2)<<16)|(int(msg.param3)<<24) if self.px4 else int(msg.param2)
                        self.base=int(msg.param1)
                    elif msg.command==M.MAV_CMD_COMPONENT_ARM_DISARM:self.armed=msg.param1>0
                    elif msg.command==M.MAV_CMD_NAV_TAKEOFF:self.altitude=msg.param7-650 if self.px4 else msg.param7
                    elif msg.command==M.MAV_CMD_NAV_LAND:self.altitude=0;self.armed=False
                    self.conn.mav.command_ack_send(msg.command,M.MAV_RESULT_ACCEPTED)
                    if self.transmit:self.telemetry()
                elif kind=='MISSION_COUNT':
                    self.count=msg.count;self.items={};self.request(0)
                elif kind in ('MISSION_ITEM_INT','MISSION_ITEM'):
                    self.items[msg.seq]=msg
                    if len(self.items)==self.count:self.conn.mav.mission_ack_send(255,190,M.MAV_MISSION_ACCEPTED)
                    else:self.request(msg.seq+1)
        except Exception as exc:self.failure=exc
    def close(self):
        self.running=False;self.thread.join(timeout=2);self.conn.close()
