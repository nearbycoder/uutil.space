#!/usr/bin/env python3
"""Lists the largest functions and sections of a .wasm file (build with --symbols for names)."""
import sys

def leb(b, p):
    v = s = 0
    while True:
        c = b[p]; p += 1; v |= (c & 127) << s; s += 7
        if c < 128: return v, p

b = open(sys.argv[1], 'rb').read(); top = int(sys.argv[2]) if len(sys.argv) > 2 else 40
p = 8; sizes = []; names = {}; imports = 0
while p < len(b):
    sid = b[p]; n, q = leb(b, p + 1); end = q + n
    label = {0: 'custom', 1: 'type', 3: 'func', 7: 'export', 10: 'code', 11: 'data'}.get(sid, str(sid))
    if sid == 0:
        ln, r = leb(b, q); label = 'custom:' + b[r:r + ln].decode(); r += ln
        if label == 'custom:name':
            while r < end:
                sub = b[r]; m, r2 = leb(b, r + 1)
                if sub == 1:
                    c, x = leb(b, r2)
                    for _ in range(c):
                        i, x = leb(b, x); l, x = leb(b, x); names[i] = b[x:x + l].decode(); x += l
                r = r2 + m
    if sid == 10:
        c, r = leb(b, q)
        for i in range(c):
            l, r = leb(b, r); sizes.append((l, i)); r += l
    print(f'{label:24}{n:>9}')
    p = end
print(f'{len(sizes)} functions')
for l, i in sorted(sizes, reverse=True)[:top]: print(f'{l:>8} {names.get(i, "#%d" % i)}')
