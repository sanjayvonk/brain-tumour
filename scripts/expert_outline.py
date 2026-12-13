"""Write public/data/expert_outline.nii.gz: a two-voxel shell around the whole expert tumour.

Run from the project root: python3 scripts/expert_outline.py
"""
import gzip
import struct

import numpy as np

raw = gzip.open('public/data/ground_truth.nii.gz').read()
off = int(struct.unpack('<f', raw[108:112])[0])
X, Y, Z = struct.unpack('<8h', raw[40:56])[1:4]
tumour = np.frombuffer(raw[off:off + X * Y * Z], np.uint8).reshape(Z, Y, X) > 0


def erode(mask):
    padded = np.pad(mask, 1)
    out = mask.copy()
    for axis in range(3):
        for step in (1, -1):
            out &= np.roll(padded, step, axis=axis)[1:-1, 1:-1, 1:-1]
    return out


# two voxels thick, so the line stays visible on the small slice panels
inner = erode(erode(tumour))
shell = (tumour & ~inner).astype(np.uint8)
with open('public/data/expert_outline.nii.gz', 'wb') as f:
    f.write(gzip.compress(raw[:off] + shell.tobytes(), 9))
