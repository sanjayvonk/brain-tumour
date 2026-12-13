"""Pack a small volume for the ASCII brain at the top of the page.

Reads the display files in public/data and writes public/data/ascii_brain.bin:
a 6-byte header (width, height, depth as uint16) followed by one byte per voxel.
The low 6 bits hold FLAIR brightness (0-63); bit 6 marks expert-labelled tumour,
bit 7 marks voxels whose conformal prediction set holds more than one class.
The volume is cropped to the brain and halved in every direction.

    python scripts/ascii_volume.py public/data
"""
import gzip
import struct
import sys
from pathlib import Path

import numpy as np

DT = {2: np.uint8, 4: np.int16, 16: np.float32}


def load(path):
    raw = gzip.open(path).read()
    dims = struct.unpack('<8h', raw[40:56])[1:4]
    dtype = DT[struct.unpack('<h', raw[70:72])[0]]
    off = int(struct.unpack('<f', raw[108:112])[0])
    n = dims[0] * dims[1] * dims[2]
    return np.frombuffer(raw[off:off + n * np.dtype(dtype).itemsize], dtype=dtype).reshape(dims[::-1])  # z, y, x


def main(folder):
    d = Path(folder)
    flair = load(d / 'flair.nii.gz').astype(np.float32)
    truth = load(d / 'ground_truth.nii.gz') > 0
    unc = load(d / 'uncertainty.nii.gz') >= 2
    brain = flair > 0
    zs, ys, xs = (np.where(brain.any(axis=a))[0] for a in [(1, 2), (0, 2), (0, 1)])
    sl = (slice(zs[0], zs[-1] + 1), slice(ys[0], ys[-1] + 1), slice(xs[0], xs[-1] + 1))
    flair, truth, unc = flair[sl], truth[sl], unc[sl]
    hi = np.percentile(flair[flair > 0], 99.5)
    b = np.clip(flair / hi, 0, 1)
    # halve each axis: average brightness, any-of for the masks
    def half(a, how):
        z, y, x = (s // 2 * 2 for s in a.shape)
        a = a[:z, :y, :x].reshape(z // 2, 2, y // 2, 2, x // 2, 2)
        return how(a, axis=(1, 3, 5))
    b = half(b, np.mean)
    truth = half(truth, np.any)
    unc = half(unc, np.any)
    v = (np.round(b * 63).astype(np.uint8)) | (truth.astype(np.uint8) << 6) | (unc.astype(np.uint8) << 7)
    depth, height, width = v.shape
    out = d / 'ascii_brain.bin'
    out.write_bytes(struct.pack('<3H', width, height, depth) + v.tobytes())
    print(out, (width, height, depth), out.stat().st_size, 'bytes')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'public/data')
