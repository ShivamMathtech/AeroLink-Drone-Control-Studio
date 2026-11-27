from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
import math

class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class Point(StrictModel):
    lat: float = Field(ge=-85, le=85)
    lon: float = Field(ge=-180, le=180)

class Waypoint(Point):
    id: str = Field(min_length=1, max_length=80)
    altitude: float = Field(ge=5, le=120)
    hold: float = Field(ge=0, le=60)

class Mission(StrictModel):
    version: Literal[1]
    name: str = Field(min_length=1, max_length=80)
    home: Point
    speed: float = Field(ge=1, le=15)
    waypoints: list[Waypoint] = Field(min_length=1, max_length=100)
    @model_validator(mode='after')
    def unique_ids(self):
        if len({p.id for p in self.waypoints}) != len(self.waypoints):
            raise ValueError('Waypoint IDs must be unique.')
        return self

class Connection(StrictModel):
    endpoint: str = Field(default='udpin:127.0.0.1:14550', min_length=3, max_length=180)
    baud: int = Field(default=57600, ge=9600, le=921600)
    control: bool = False

class Action(StrictModel):
    command: Literal['arm','disarm','takeoff','hold','rtl','land','mission']
    target: int = Field(ge=1, le=254)
    preflight: bool = False
    altitude: float = Field(default=30, ge=5, le=120)

class Upload(StrictModel):
    mission: Mission
    target: int = Field(ge=1, le=254)


def distance(a, b):
    lat1, lat2 = math.radians(a['lat']), math.radians(b['lat'])
    dlat, dlon = lat2-lat1, math.radians(b['lon']-a['lon'])
    h = math.sin(dlat/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin(dlon/2)**2
    return 6371000*2*math.atan2(math.sqrt(h), math.sqrt(max(0,1-h)))
