"""Optional measured placement hints; never a source of test selection."""
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET


def read_weights(path):
    try:
        value = json.loads(Path(path).read_text())
        if not isinstance(value, dict):
            return {}
        return {key: float(seconds) for key, seconds in value.items()
                if isinstance(seconds, (int, float)) and math.isfinite(seconds) and seconds > 0}
    except (OSError, ValueError, TypeError):
        return {}


def collect(directory, destination):
    weights = read_weights(destination)
    for file in Path(directory).rglob('TEST-*.xml'):
        suite = ET.parse(file).getroot()
        seconds = float(suite.get('time', '0'))
        if suite.get('name') and math.isfinite(seconds) and seconds > 0:
            weights[suite.get('name')] = seconds
    target = Path(destination)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(weights, sort_keys=True, indent=2))


def bounded_count(value, default):
    count = int(value) if value is not None else default
    if not 1 <= count <= 16:
        raise ValueError('Test concurrency must be 1..16')
    return count
