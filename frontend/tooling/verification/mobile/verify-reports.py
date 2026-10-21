"""Reject missing, failed or skipped Maestro flows; raw artifacts may contain fixture OTPs."""
from pathlib import Path
import sys
from defusedxml import ElementTree as ET

FLOWS = ['01-session', '02-task', '05-notifications', '06-complete-task', '07-complete-task-without-evidence', '04-settings']

def verify(directory):
    for flow in FLOWS:
        path = Path(directory) / (flow + '.xml')
        root = ET.fromstring(path.read_text(), forbid_dtd=True, forbid_entities=True, forbid_external=True)
        cases = list(root.iter('testcase'))
        if len(cases) != 1 or any(list(root.iter(tag)) for tag in ('failure', 'error', 'skipped')):
            raise ValueError('Maestro flow missing, failed or skipped: ' + flow)
    return len(FLOWS)

if __name__ == '__main__':
    print(f'Verified {verify(sys.argv[1])} Maestro flows; none skipped.')
